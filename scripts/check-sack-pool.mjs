// Public RPC reads only. No keys, wallet, signing, send RPCs or deployable output.
// Test amounts and midpoint are a reproducible fixture, never an opening-price oracle.
import assert from "node:assert/strict";
import {getContractAddress,zeroAddress,parseAbi,formatEther,stringToHex,encodeFunctionData,encodeAbiParameters as pack,parseAbiParameters as spec,keccak256,decodeAbiParameters} from "viem";
import solc from "solc";
import {pub,ZAP_ABI} from "../src/wallet.ts";
import {sack,assets,checkFactory,costs,total} from "../src/seed.ts";
import {pools,permit,quoteLeg,zap} from "../src/router.ts";
import settings from "../src/elysium.json" with {type:"json"};
import basket from "../src/basket.json" with {type:"json"};
import birth from "../data/recipe.json" with {type:"json"};

const manager="0xe2e105d3f7209a9da11f83ccf3e7398a753823f1";
const positions="0x1d1c51b9d07fd27d36412a2b66cc23d19eb3e518";
const zero=zeroAddress;
const key=[zero,sack,3000,60,zero],keyType="(address,address,uint24,int24,address)";
const id=keccak256(pack(spec(keyType),[key]));
function sqrt(n){
  let x=n,y=(x+1n)/2n;
  while(y<x){x=y;y=(n/y+y)/2n}
  return x;
}
// Probe two trade sizes, as prices can depend on order size.
const shares=process.argv.includes("--larger")?10n**17n:10n**16n;
const liquidity=10n**15n;
const lpCap=10n**15n;
const cap=shares===10n**17n?3n*10n**16n:10n**16n;
async function main(){
  await checkFactory(pub);
  const block=await pub.getBlock({blockTag:"latest"});
  const blockNumber=block.number;
  const read=(address,sig,args=[])=>pub.readContract({address,abi:parseAbi(["function "+sig]),functionName:sig.split("(")[0],args,blockNumber});
  for(const [name,expected] of [["poolManager",manager],["positionManager",positions]]){
    assert.equal((await read(settings.registry,"get(bytes32) view returns(address)",[stringToHex(name,{size:32})])).toLowerCase(),expected);
  }
  assert.equal((await read(positions,"poolManager() view returns(address)")).toLowerCase(),manager);
  assert.deepEqual((await read(sack,"assets() view returns(address[])")).map(a=>a.toLowerCase()),assets);
  const account=(await pub.getTransaction({hash:birth.createdTx})).from;
  const [mint,redeem]=await Promise.all(["previewMint","previewRedeem"].map(fn=>read(sack,fn+"(uint256) view returns(uint256[])",[shares])));
  const [asks,bids]=await Promise.all([costs(pub,mint,blockNumber),Promise.all(redeem.map(async (amount,i)=>{
    if(basket[i].s==="WHYPE")return amount;
    return (await quoteLeg(pub,assets[i],true,amount,100,blockNumber)).out;
  }))]);
  assert(asks.every(v=>v>0n)&&bids.every(v=>v>0n));
  const buy={composite:sack,shares,routes:assets.map(pools),maxSpend:asks.map(()=>cap),to:account,deadline:block.timestamp+180n};
  const value=cap;
  const {result:spent}=await pub.simulateContract({account,address:zap,abi:ZAP_ABI,functionName:"zapIn",args:[buy],value,blockNumber});
  const bid=total(bids),ask=total(spent);
  buy.maxSpend=spent.map(v=>(v*101n+99n)/100n);
  assert(total(buy.maxSpend)<value);
  console.log("Block",blockNumber,new Date(Number(block.timestamp)*1000).toISOString(),"key",id);
  console.log("For",formatEther(shares),"SACK, HYPE excluding gas",{
    perLegMintEstimate:formatEther(total(asks)),zapMint:formatEther(ask),separateRedemptionSwapEstimate:formatEther(bid),
    gapPctOfAsk:Number((ask-bid)*10000n/ask)/100
  });
  // Currency0 is native HYPE. Currency1 is SACK. Both have 18 decimals.
  const mid=(bid+ask)/2n;
  const mark=sqrt((shares<<192n)/mid);
  const init=parseAbi(["function initialize("+keyType+" key,uint160 sqrtPriceX96) returns(int24)"]);
  const {result:tick}=await pub.simulateContract({account,address:manager,abi:init,functionName:"initialize",args:[key,mark],blockNumber});
  console.log("PoolManager.initialize eth_call passed, simulated tick",tick);
  // Test a complete call in transient state including liquidity settlement.
  // Revert unconditionally, so even an accidental submission cannot fund the pool.
  const source=`pragma solidity 0.8.30;
  interface NFT {function ownerOf(uint256) external view returns(address);function nextTokenId() external view returns(uint256);}
  interface Token {function balanceOf(address) external view returns(uint256);}
  contract Probe {
    error Completed(uint256 hypeUsed,uint256 sackUsed,uint256 positionId);
    constructor(address[] memory targets,bytes[] memory data,uint256 buyValue,uint256 deposit) payable {
      NFT nft=NFT(targets[4]);
      uint256 pos=nft.nextTokenId();
      uint256 beforeHype; uint256 beforeSack;
      for(uint256 i;i<targets.length;i++){
        if(i==4){beforeHype=address(this).balance;beforeSack=Token(targets[1]).balanceOf(address(this));}
        (bool ok,bytes memory result)=targets[i].call{value:i==0?buyValue:i==4?deposit:0}(data[i]);
        if(!ok)assembly{revert(add(result,32),mload(result))}
      }
      require(nft.ownerOf(pos)==msg.sender,"missing LP NFT");
      revert Completed(beforeHype-address(this).balance,beforeSack-Token(targets[1]).balanceOf(address(this)),pos);
    }
  }`;
  const output=JSON.parse(solc.compile(JSON.stringify({language:"Solidity",sources:{"Probe.sol":{content:source}},settings:{evmVersion:"paris",outputSelection:{"*":{"*":["evm.bytecode.object"]}}}})));
  const initcode=output.contracts["Probe.sol"].Probe.evm.bytecode.object;
  const encode=(sig,args)=>encodeFunctionData({abi:parseAbi(["function "+sig]),functionName:sig.split("(")[0],args});
  const to=getContractAddress({from:account,nonce:BigInt(await pub.getTransactionCount({address:account,blockNumber}))});
  const mintCall=encodeFunctionData({abi:ZAP_ABI,functionName:"zapIn",args:[{...buy,to}]});
  const mintParams=pack(spec(keyType+",int24,int24,uint256,uint128,uint128,address,bytes"),[key,-887220,887220,liquidity,lpCap,shares,account,"0x"]);
  const data=pack(spec("bytes,bytes[]"),["0x020d14",[mintParams,pack(spec("address,address"),[zero,sack]),pack(spec("address,address"),[zero,to])]]);
  const inputs=[mintCall,encode("approve(address,uint256)",[permit,shares]),encode("approve(address,address,uint160,uint48)",[sack,positions,shares,Number(buy.deadline)]),
    encodeFunctionData({abi:init,functionName:"initialize",args:[key,mark]}),encode("modifyLiquidities(bytes,uint256)",[data,buy.deadline])];
  const bounded=total(buy.maxSpend);
  const args=pack(spec("address[],bytes[],uint256,uint256"),[[zap,sack,permit,manager,positions],inputs,bounded,lpCap]);
  try{
    await pub.call({account,data:"0x"+initcode+args.slice(2),value:bounded+lpCap,blockNumber});
    throw Error("Missing simulation proof");
  }catch(e){
    const proof=e.walk?.(x=>typeof x.data==="string")?.data;
    const expected=keccak256(stringToHex("Completed(uint256,uint256,uint256)")).slice(0,10);
    if(!proof||proof.slice(0,10)!==expected)throw Error("LP simulation failed "+[e.shortMessage,e.details,proof?.slice(0,128),expected].join(" ").slice(0,270));
    const [hypeUsed,sackUsed,position]=decodeAbiParameters(spec("uint256,uint256,uint256"),"0x"+proof.slice(10));
    assert(hypeUsed>0n&&hypeUsed<=lpCap&&sackUsed>0n&&sackUsed<=shares);
    console.log("Liquidity settlement + NFT ownership check passed in reverted eth_call",{hype:formatEther(hypeUsed),sack:formatEther(sackUsed),position});
  }
}
main().catch(e=>{console.error(e.shortMessage??e.message.slice(0,300),e.details?.slice(0,120));process.exitCode=1});

