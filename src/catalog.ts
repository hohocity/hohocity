import {encodeAbiParameters,encodeFunctionData,formatUnits,isAddress,keccak256,parseAbi,parseAbiParameters,zeroAddress,type Address,type Hex,type PublicClient} from "viem";
import config from "./elysium.json" with {type:"json"};
import init from "./custom-init.json" with {type:"json"};
import {factory,seedAbi,label,total} from "./seed.ts";
import type {Pool} from "./router.ts";

export type Listing={imageUrl?:string;usd?:number;address:Address;symbol:string;name:string;decimals:number;rewardAsset:Address|null;blocked?:unknown;route?:{hops:(Pool&{poolId:Hex})[]}|null};
export const wrap="0xba876237b0f021a6c6d852d6c26e107997cc5e81";
const hook="0x6b1216a40b65c83e9c9e18a562c446697b8cf8ec";
const exact=parseAbi(["function quoteExactInput((address exactCurrency,(address intermediateCurrency,uint24 fee,int24 tickSpacing,address hooks,bytes hookData)[] path,uint128 exactAmount) params) returns (uint256 amountOut,uint256 gasEstimate)","function quoteExactOutput((address exactCurrency,(address intermediateCurrency,uint24 fee,int24 tickSpacing,address hooks,bytes hookData)[] path,uint128 exactAmount) params) returns (uint256 amountIn,uint256 gasEstimate)"]);
const info=parseAbi(["function rewardAsset() view returns(address)","function decimals() view returns(uint8)","function symbol() view returns(string)"]);
const params=[{type:"string"},{type:"string"},{type:"tuple[]",components:[
  {name:"token",type:"address"},{name:"units",type:"uint128"},{name:"cap",type:"uint128"},
  {name:"path",type:"tuple[]",components:[{name:"currency",type:"address"},{name:"fee",type:"uint24"},{name:"spacing",type:"int24"},{name:"hooks",type:"address"},{name:"data",type:"bytes"}]}
]},{type:"uint256"},{type:"uint256"}] as const;
const address=(s:unknown):s is Address=>typeof s==="string"&&isAddress(s)&&s.toLowerCase()===s;
export async function searchCatalog(q:string,signal?:AbortSignal){
  if(!q.trim())return [];
  const res=await fetch("https://api.montramarkets.xyz/api/composites/assets?limit=20&search="+encodeURIComponent(q.trim()),{signal:signal??AbortSignal.timeout(9500),cache:"no-store"});
  if(!res.ok)throw Error("Montra search unavailable.");
  const {assets}=await res.json() as {assets:Listing[]};
  return assets.filter(l=>address(l.address)&&l.address!==zeroAddress&&typeof l.symbol==="string"&&l.symbol.length<=48&&Number.isInteger(l.decimals)&&l.decimals>=0&&l.decimals<=36&&(l.rewardAsset===null||address(l.rewardAsset)));
}
export function pathFor(l:Listing){
  if(l.blocked)throw Error(l.symbol+" is blocked by Montra.");
  if(l.address===wrap)return [];
  const route=l.route?.hops;
  if(!route?.length||route.length>5)throw Error("No HYPE route for "+l.symbol+".");
  let c:Address=zeroAddress;
  const seen=new Set<Address>([c]);
  const path=route.map(h=>{
    const {currency0,currency1,fee,tickSpacing,hooks}=h;
    if(!address(currency0)||!address(currency1)||currency0>=currency1||![currency0,currency1].includes(c)||
      !(hooks===zeroAddress||hooks===hook)||!Number.isInteger(fee)||fee<0||(fee>1000000&&fee!==8388608)||
      !Number.isInteger(tickSpacing)||tickSpacing<=0||tickSpacing>32767||
      keccak256(encodeAbiParameters(parseAbiParameters("address,address,uint24,int24,address"),[currency0,currency1,fee,tickSpacing,hooks]))!==h.poolId)
      throw Error(hooks!==zeroAddress&&hooks!==hook?l.symbol+" trades in an outside pool this exchange doesn’t use yet.":"Unsupported pool for "+l.symbol+".");
    c=c===currency0?currency1:currency0;
    if(seen.has(c))throw Error("Circular quote route.");
    seen.add(c);
    return {intermediateCurrency:c,fee,tickSpacing,hooks:hooks as Address,hookData:"0x" as Hex};
  });
  if(c!==l.address)throw Error("Wrong destination on "+l.symbol+".");
  return path;
}
export function extraAssets(tokens:Listing[]){
  const extras=new Set(tokens.flatMap(l=>l.rewardAsset===null?[]:[l.rewardAsset===zeroAddress?wrap:l.rewardAsset]));
  tokens.forEach(l=>extras.delete(l.address));return [...extras];
}
export async function customSeed(client:PublicClient,tokens:Listing[],weights:number[],ticker:string,budget:bigint,bps:number,blockNumber:bigint,deadline:bigint,frozen?:bigint[],manual?:bigint[]){
  const [name,symbol]=label(ticker);
  const ids=tokens.map(t=>t.address),extra=extraAssets(tokens);
  if(new Set(ids).size!==ids.length||ids.length<2||ids.length+extra.length>16||tokens.some(t=>t.blocked))throw Error("Choose at least two different assets and at most 16 including rewards.");
  if(!Number.isInteger(bps)||bps<1||bps>500||budget<=0n||budget>=2n**128n)throw Error("Check budget and slippage.");
  if(!manual&&(weights.length!==ids.length||weights.some(n=>!Number.isInteger(n)||n<=0)||weights.reduce((a,b)=>a+b)!==10000))throw Error("Use positive weights adding up to 100%.");
  const all=await Promise.all([...ids,...extra].sort().map(async id=>{
    const i=ids.indexOf(id);
    const l=id===wrap?{address:wrap,symbol:"WHYPE",decimals:18,name:"Wrapped HYPE",rewardAsset:null} as Listing:(await searchCatalog(id)).find(t=>t.address===id);
    if(!l||l.blocked||i>=0&&(l.symbol!==tokens[i].symbol||l.decimals!==tokens[i].decimals||l.rewardAsset!==tokens[i].rewardAsset))throw Error("Asset data changed. Check "+id+" on Montra.");
    const claim=i>=0&&l.rewardAsset!==null;
    const [decimals,symbol,reward]=await Promise.all([
      client.readContract({address:id,abi:info,functionName:"decimals",blockNumber}),
      client.readContract({address:id,abi:info,functionName:"symbol",blockNumber}),
      claim?client.readContract({address:id,abi:info,functionName:"rewardAsset",blockNumber}):null]);
    if(decimals!==l.decimals||symbol!==l.symbol||claim&&reward?.toLowerCase()!==l.rewardAsset)throw Error("Contract data mismatch for "+id);
    const path=manual?[]:pathFor(l);
    const reverse=path.map((p,k)=>({...p,intermediateCurrency:k?path[k-1].intermediateCurrency:zeroAddress}));
    const quote=async (exactAmount:bigint,out:boolean)=>{
      if(id===wrap)return exactAmount;
      if(exactAmount<1n||exactAmount>=2n**128n)throw Error("Invalid size for "+l.symbol);
      try{
        const {result}=await client.simulateContract({address:config.quoter as Address,abi:exact,functionName:out?"quoteExactOutput":"quoteExactInput",blockNumber,
         args:[{exactCurrency:out?id:zeroAddress,path:out?reverse:path,exactAmount}]});
        if(result[0]<=0n)throw Error();return result[0];
      }catch{throw Error("No executable quote for "+l.symbol+". Adjust size or use held quantities.")}
    };
    return {id,i,l,claim,quote,reverse};
  }));
  const floor=1000000n;
  const reserve=manual?0n:total(await Promise.all(all.map(a=>a.i<0?a.quote(floor,true):0n)));
  const pool=(budget*10000n/BigInt(10000+bps)-reserve)*999n/1000n;
  if(!manual&&pool<=0n)throw Error("Budget cannot cover the required reward assets.");
  const mask=all.reduce((m,a,j)=>a.claim?m|1n<<BigInt(j):m,0n);
  const units=await Promise.all(all.map((a,j)=>frozen?.[j]??(a.i<0?floor:manual?manual[a.i]:a.quote(pool*BigInt(weights[a.i])/10000n,false))));
  if(units.some(n=>!n||n<floor||n>=2n**128n))throw Error("Each leg must have at least 1,000,000 base units. Increase the seed.");
  const assets=all.map(a=>a.id);
  const lines=all.map(({l,id,i},j)=>formatUnits(units[j],l.decimals)+" "+l.symbol+(i<0?" (reward)":"")+" · "+id);
  if(manual)return {assets,units,lines,call:{to:factory,data:encodeFunctionData({abi:seedAbi,functionName:"create",args:[name,symbol,assets,units,mask]}),value:0n}};
  const rows=await Promise.all(all.map(async(a,j)=>{
    const cost=await a.quote(units[j],true);
    const cap=a.id===wrap?cost:(cost*BigInt(10000+bps)+9999n)/10000n;
    return {token:a.id,units:units[j],cap,path:a.reverse.map(h=>({currency:h.intermediateCurrency,fee:h.fee,spacing:h.tickSpacing,hooks:h.hooks,data:h.hookData}))};
  }));
  const value=total(rows.map(r=>r.cap));
  if(value>budget||rows.some(r=>r.cap<=0n||r.cap>=2n**128n))throw Error("Route caps exceed the budget. Recalculate the seed.");
  const data=(init.init+encodeAbiParameters(params,[name,symbol,rows,mask,deadline]).slice(2)) as Hex;
  return {assets,units,lines,call:{data,value}};
}
