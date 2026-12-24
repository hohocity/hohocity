import {encodeAbiParameters as pack,parseAbi,parseAbiParameters as spec,encodeFunctionData,stringToHex,zeroAddress,type Address,type PublicClient,type Hex} from "viem";
import {route,split,quoteLeg,verifyVenue,type Pool} from "./router.ts";
import basket from "./basket.json" with {type:"json"};
import config from "./elysium.json" with {type:"json"};
import code from "./assembler.json" with {type:"json"};

export const factory=config.compositeFactory as Address;
export const sack=config.sack as Address;
export const creation="0xae755be133214e2adc54d9af78f6e3f28cad8c2a637a2008681016930cb887ea";
export const seedAbi=parseAbi(["function create(string name,string symbol,address[] assets,uint256[] units,uint256 claimMask) returns(address composite)"]);
const exactAbi=parseAbi(["function quoteExactOutput((address exactCurrency,(address intermediateCurrency,uint24 fee,int24 tickSpacing,address hooks,bytes hookData)[] path,uint128 exactAmount) params) returns (uint256 amountIn,uint256 gasEstimate)"]);
export const vaultAbi=parseAbi(["function previewMint(uint256) view returns(uint256[])","function isComposite(address) view returns(bool)"]);
export const assets=basket.map(l=>l.a as Address);
export async function checkFactory(client:PublicClient){
  await Promise.all([verifyVenue(client),verifyVenue(client,true)]);
  const current=await client.readContract({address:config.registry as Address,abi:parseAbi(["function get(bytes32) view returns(address)"]),functionName:"get",args:[stringToHex("compositeFactory",{size:32})]});
  if(current.toLowerCase()!==factory || !await client.readContract({address:factory,abi:vaultAbi,functionName:"isComposite",args:[sack]}))throw Error("Factory changed. Launch paused.");
}
export async function exactCost(client:PublicClient,i:number,exactAmount:bigint,blockNumber:bigint){
  if(!exactAmount||basket[i].s==="WHYPE")return exactAmount;
  return priceOut(client,assets[i],exactAmount,blockNumber,undefined,basket[i].s);
}
export async function priceOut(client:PublicClient,token:Address,exactAmount:bigint,blockNumber:bigint,venue:Pool[]|undefined,symbol:string){
  const forward=route(token,false,venue);
  const path=forward.map((hop,j)=>({...hop,intermediateCurrency:j?forward[j-1].intermediateCurrency:zeroAddress}));
  try{
    return (await client.simulateContract({address:config.quoter as Address,abi:exactAbi,functionName:"quoteExactOutput",blockNumber,args:[{exactCurrency:token,path,exactAmount}]})).result[0];
  }catch(e){throw Error("Cannot price "+symbol+" at this size. Refresh the route or reduce the amount.",{cause:e})}
}
export const costs=(client:PublicClient,units:readonly bigint[],block:bigint)=>Promise.all(units.map((n,i)=>exactCost(client,i,n,block)));
export const total=(list:readonly bigint[])=>list.reduce((s,n)=>s+n,0n);
export async function recipe(client:PublicClient,budget:bigint,weights:number[],bps:number,block:bigint){
  if(weights.some(n=>n===0))throw Error("Choose a positive percentage for all six assets.");
  const reserve=await exactCost(client,7,1000000n,block)+1000000n;
  const parts=split((budget*10000n/BigInt(10000+bps)-reserve)*999n/1000n,weights);
  let j=0;
  return Promise.all(basket.map(async l=>l.reward?1000000n:(await quoteLeg(client,l.a as Address,false,parts[j++],bps,block)).out));
}
export function label(code:string){
  if(!/^[A-Z0-9]{2,6}$/.test(code))throw Error("Enter 2–6 letters or digits for the ticker.");
  return ["North Pole "+code,"NP"+code] as const;
}
export function held(code:string,units:bigint[]){
  return {to:factory,data:encodeFunctionData({abi:seedAbi,functionName:"create",args:[...label(code),assets,units,95n]}),value:0n};
}
export function assemble(ticker:string,units:bigint[],prices:bigint[],bps:number,deadline:bigint){
  if(units.length!==8||prices.length!==8||!Number.isInteger(bps)||bps<1||bps>500||units.some((u,i)=>u<(ticker?1000000n:0n)||u>=2n**128n||!!u!==!!prices[i]))throw Error("Invalid seed or route bounds.");
  const caps=prices.map((n,i)=>i===5?n:(n*BigInt(10000+bps)+9999n)/10000n);
  const [name,symbol]=ticker?label(ticker):["",""];
  const args=pack(spec("string,string,uint128[8],uint128[8],uint256"),[name,symbol,units as [bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint],caps as [bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint],deadline]);
  const value=total(caps);
  if(!value)throw Error("All required assets are already in your wallet.");
  return {data:(code.init+args.slice(2)) as Hex,value};
}
