// Read only. eth_call initcode wrappers exercise transfers and approvals without
// depending on prior allowances, wallet connection or persistent state.
import solc from "solc";
import {encodeAbiParameters,parseAbiParameters,parseAbi,encodeFunctionData,decodeFunctionData,decodeAbiParameters,formatEther} from "viem";
import {pub,review,ZAP_ABI} from "../src/wallet.ts";
import {sack,assets,assemble,costs} from "../src/seed.ts";
import {pools,zap,permit,router,six,order,quoteLeg} from "../src/router.ts";
import basket from "../src/basket.json" with {type:"json"};
import assert from "node:assert/strict";
const account=(await pub.getTransaction({hash:"0x8b2380b6206ff961cc636c99c8988ed776a6c3f5a0bee9a84d972de744ef5205"})).from;
const req={account,amount:10n**16n,weights:six.map(l=>l.w*100),side:"Buy",bps:100,ticker:"STAR",symbol:"BLOB"};
const compiler=JSON.parse(solc.compile(JSON.stringify({language:"Solidity",sources:{"Test.sol":{content:`
pragma solidity 0.8.30;
contract Probe{
 constructor(address[] memory to, bytes[] memory data) payable {
   bytes memory result;
   for(uint i; i<to.length; i++){
     bool ok;
     (ok,result)=to[i].call{value:i==0?msg.value:0}(data[i]);
     if(!ok) assembly {revert(add(result,32),mload(result))}
   }
   assembly {return(add(result,32),mload(result))}
 }
}`}},settings:{evmVersion:'paris',outputSelection:{"*":{"*":["evm.bytecode.object"]}}}})));
const probe=compiler.contracts["Test.sol"].Probe.evm.bytecode.object;
import {getContractAddress} from "viem";
const owner=getContractAddress({from:account,nonce:BigInt(await pub.getTransactionCount({address:account}))});
const encode=(def,args)=>encodeFunctionData({abi:parseAbi(["function "+def]),functionName:def.split("(")[0],args});
async function test(to,data,value){
  const args=encodeAbiParameters(parseAbiParameters("address[],bytes[]"),[to,data]);
  return (await pub.call({account,data:"0x"+probe+args.slice(2),value})).data;
}
const approval=(spender,units)=>encode("approve(address,uint256)",[spender,units]);
const deadline=BigInt(Math.floor(Date.now()/1000)+900);
try{
 for(const mode of ["Split","Create","SACK"]){
   const t=await review({...req,mode});
   await pub.call({...t.call,account});
   console.log(t.action,"OK",formatEther(t.call.value),"HYPE");
   if(mode!=="SACK")continue;
   const b=decodeFunctionData({abi:ZAP_ABI,data:t.call.data}).args[0];
   const buy=encodeFunctionData({abi:ZAP_ABI,functionName:"zapIn",args:[{...b,to:owner}]});
   const sale={composite:sack,shares:b.shares,skipMask:0n,minAssets:assets.map(()=>0n),routes:assets.map(pools),minOut:assets.map(()=>0n),to:owner,deadline};
   const roundtrip=async s=>decodeAbiParameters(parseAbiParameters("uint256[],uint256[]"),await test([zap,sack,zap],[buy,approval(zap,b.shares),encodeFunctionData({abi:ZAP_ABI,functionName:"zapOut",args:[s]})],t.call.value));
   const [amounts,out]=await roundtrip(sale);
   const floor=x=>x*99n/100n;
   await roundtrip({...sale,minAssets:amounts.map(floor),minOut:out.map(floor)});
   console.log("SACK zapIn + allowance + zapOut with floors",out);
 }
 const block=await pub.getBlockNumber({cacheTime:0});
 const units=basket.map(l=>BigInt(l.units)/10n);
 const prepare=assemble("",units,await costs(pub,units,block),100,deadline);
 console.log("Prepare partial seed",await pub.estimateGas({...prepare,account}));
 for(const l of six){
   const buy=await quoteLeg(pub,l.a,false,10n**15n,100,block);
   const sell=await quoteLeg(pub,l.a,true,buy.min,100,block);
   const result=await test([router,l.a,permit,router],[order([buy],false,deadline).data,approval(permit,buy.min),encode("approve(address,address,uint160,uint48)",[l.a,router,buy.min,Number(deadline)]),order([sell],true,deadline).data],buy.input);
   console.log(l.s,"buy + Permit2 + sell OK");
 }
}catch(e){console.error(e.shortMessage??e.message.slice(0,150),e.details?.slice(0,200),e.cause?.data?.slice?.(0,150),e.stack.split("\n").slice(-3));process.exitCode=1}
