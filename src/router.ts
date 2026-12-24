import {treasury} from "./cityFee.ts";
import {encodeAbiParameters as pack, encodeFunctionData, parseAbi, parseAbiParameters as spec, zeroAddress, stringToHex, type Address, type Hex, type PublicClient} from "viem";
import contracts from "./elysium.json" with {type:"json"};
import basket from "./basket.json" with {type:"json"};

export const router=contracts.universalRouter as Address, permit=contracts.permit2 as Address, zap=contracts.compositeZap as Address;
export const six=basket.filter(l=>!l.reward);
export type Pool={currency0:Address;currency1:Address;hooks:Address;fee:number;tickSpacing:number};
export function pools(token:string):Pool[]{
  const hops=(contracts.pools as Record<string,Pool[]>)[token.toLowerCase()];
  if(!hops)throw Error("No reviewed route for this token.");
  return hops;
}
export function route(token:Address,sell:boolean,venue?:Pool[]){
  const hops=(venue??pools(token)).slice();
  if(sell)hops.reverse();
  let c=sell?token:zeroAddress;
  const path=hops.map(({currency0,currency1,fee,tickSpacing,hooks})=>{
    if(c.toLowerCase()===currency0)c=currency1;
    else if(c.toLowerCase()===currency1)c=currency0;
    else throw Error("Disconnected swap path.");
    return {intermediateCurrency:c,fee,tickSpacing,hooks,hookData:"0x" as Hex};
  });
  if(!path.length||c.toLowerCase()!==(sell?zeroAddress:token.toLowerCase()))throw Error("Invalid output currency.");
  return path;
}
export async function verifyVenue(client:PublicClient,composite=false){
  if(await client.getChainId()!==99901)throw Error("Wrong RPC chain.");
  await Promise.all((composite?["compositeZap"] as const:["universalRouter","permit2","quoter"] as const).map(async key=>{
    const live=await client.readContract({address:contracts.registry as Address,abi:parseAbi(["function get(bytes32) view returns (address)"]),functionName:"get",args:[stringToHex(key,{size:32})]});
    if(live.toLowerCase()!==contracts[key])throw Error("Montra changed its "+key+". Trading paused for review.");
  }));
}
export function split(amount:bigint,bps:number[]){
  if(amount<=0n||amount>=2n**128n || bps.length!==six.length || bps.some(n=>!Number.isInteger(n)||n<0||n>10000) || bps.reduce((a,b)=>a+b,0)!==10000)
    throw Error("Set the allocation to exactly 100% and enter a positive amount.");
  const parts=bps.map(n=>amount*BigInt(n)/10000n);
  parts[bps.indexOf(Math.max(...bps))]+=amount-parts.reduce((a,b)=>a+b,0n);
  if(parts.some((v,i)=>bps[i]>0&&!v))throw Error("Amount too small for this split.");
  return parts;
}
export function minimum(amount:bigint,bps:number){
  if(!Number.isInteger(bps)||bps<1||bps>500)throw Error("Slippage must be 0.01–5%.");
  const min=amount*BigInt(10000-bps)/10000n;
  if(!min)throw Error("Order is too small to protect the output.");
  return min;
}
const quoterAbi=parseAbi(["function quoteExactInput((address exactCurrency,(address intermediateCurrency,uint24 fee,int24 tickSpacing,address hooks,bytes hookData)[] path,uint128 exactAmount) params) returns (uint256 amountOut,uint256 gasEstimate)"]);
export type Fill={token:Address;input:bigint;out:bigint;min:bigint;impact:number|null};
export async function quoteLeg(client:PublicClient,token:Address,sell:boolean,input:bigint,bps:number,blockNumber:bigint,venue?:Pool[]):Promise<Fill>{
  const path=route(token,sell,venue);
  const read=async(exactAmount:bigint)=>(await client.simulateContract({address:contracts.quoter as Address,abi:quoterAbi,functionName:"quoteExactInput",blockNumber,
    args:[{exactCurrency:sell?token:zeroAddress,path,exactAmount}]})).result[0];
  const probe=input/1000n;
  // Say what the trader can do about it, not which contract call failed.
  const quoted=()=>read(input).catch(e=>{throw /revert/i.test(String((e as Error).message))?Error("The pool can’t fill this size. Try a smaller amount or another route.",{cause:e}):e});
  const [out,unit]=await Promise.all([quoted(),probe?read(probe).catch(()=>0n):0n]);
  const impact=unit>0n?100*(1-Number(out*probe)/Number(unit*input)):null;
  return {token,input,out,min:minimum(out,bps),impact};
}
const swap=spec("(address currencyIn,(address intermediateCurrency,uint24 fee,int24 tickSpacing,address hooks,bytes hookData)[] path,uint256[] minHopPriceX36,uint128 amountIn,uint128 amountOutMinimum)");
const currency=spec("address,uint256");
const routerAbi=parseAbi(["function execute(bytes commands,bytes[] inputs,uint256 deadline) payable"]);
export type Call={to?:Address;data:Hex;value:bigint};
// Each command has a separate settlement and minimum. No allow-revert bits.
// A swap that cannot meet its reviewed floor reverts the entire transaction.
export function order(fills:Fill[],sell:boolean,deadline:bigint,venue?:Pool[],fee=0n):Call{
  if(!fills.length||fills.length>6||sell&&fills.length!==1)throw Error("Invalid order.");
  const inputs=fills.map(({token,input,out,min})=>{
    if(min<=0n||min>out||(venue?fills.length!==1:!six.some(l=>l.a===token.toLowerCase())))throw Error("Invalid swap.");
    const from=sell?token:zeroAddress,to=sell?zeroAddress:token;
    return pack(spec("bytes,bytes[]"),["0x070c0f",[
      pack(swap,[{currencyIn:from,path:route(token,sell,venue),minHopPriceX36:[],amountIn:input,amountOutMinimum:min}]),
      pack(currency,[from,input]),pack(currency,[to,min])
    ]]);
  });
  if(!sell)inputs.push(pack(spec("address,address,uint256"),[zeroAddress,"0x0000000000000000000000000000000000000001",0n]));
    if(fee){
    if(fee<0n||fee>(fills.reduce((n,f)=>n+f.input,0n)+fee)/100n)throw Error("Invalid fee cap.");
    inputs.unshift(pack(spec(sell?"address,address,uint160":"address,address,uint256"),[sell?fills[0].token:zeroAddress,treasury,fee]));
  }
  const commands=("0x"+(fee?sell?"02":"05":"")+"10".repeat(fills.length)+(sell?"":"04")) as Hex;
  return {to:router,value:sell?0n:fee+fills.reduce((sum,f)=>sum+f.input,0n),
    data:encodeFunctionData({abi:routerAbi,functionName:"execute",args:[commands,inputs,deadline]})};
}
