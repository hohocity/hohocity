import {isAddress,parseAbi,zeroAddress,type Address,type PublicClient} from "viem";
import {pathFor,searchCatalog,wrap,type Listing} from "./catalog.ts";
import {factory,vaultAbi} from "./seed.ts";
import type {Pool} from "./router.ts";

export const marketAPI="https://api.montramarkets.xyz/api/";
export type Market={imageUrl?:string;cap?:number;address:Address;symbol:string;kind:"token"|"composite";name?:string;usd?:number;change?:number;quote?:string;quoteDecimals?:number;pool?:boolean;count?:number;digits?:number;volume?:number};
type Entry={imageUrl?:string;marketCapUsd?:number;address:Address;symbol:string;name:string;priceUsd?:number;quote?:{symbol:string;decimals:number};change24hPct?:number;volume24hUsd?:number;value?:{usd:number;change24hPct?:number};legs?:unknown[];pool?:{poolId:string;reserveHype?:string};barred?:boolean};
type Vault=Entry&{factory:Address;recipe:Listing[];claimMask:string;pools:{poolId:Address;fee:number;tickSpacing:number}[]};
// A listed pool with nothing in it cannot fill an order. Treat it as no pool, so the basket route is offered.
export const filled=(pool?:{reserveHype?:string}|null)=>!!pool&&(pool.reserveHype===undefined||/^\d{1,78}$/.test(pool.reserveHype)&&BigInt(pool.reserveHype)>=10n**15n);
export async function marketData<T>(path:string,signal?:AbortSignal):Promise<T>{
 const r=await fetch(marketAPI+path,{signal:signal??AbortSignal.timeout(12000),cache:"no-store"});
 if(!r.ok)throw Error("Montra market data unavailable.");
 return r.json();
}
export async function discover(kind:Market["kind"],query:string,page:number,signal:AbortSignal,building=false){
 const q=query.trim(),direct=isAddress(q,{strict:false});
 const vault=kind==="composite";
 const base=vault?"composites":"tokens";
 let entries:Entry[]=[],more=false;
 if(direct){
   try{entries=[await marketData<Entry>(base+"/"+q.toLowerCase(),signal)]}catch{if(vault)throw Error("Composite address unavailable.")}
 }else if(vault){
   entries=(await marketData<{composites:Entry[]}>("composites?limit=100",signal)).composites
    .filter(l=>(l.name+" "+l.symbol+" "+l.address).toLowerCase().includes(q.toLowerCase()));
 }else{
   const data=await marketData<{tokens:Entry[];pages:number}>("tokens?limit=30&sort=trending&page="+page+(q?"&search="+encodeURIComponent(q):""),signal);
   entries=data.tokens;more=page<data.pages;
 }
 const result:Market[]=entries.filter(l=>l&&!l.barred&&isAddress(l.address)&&l.symbol&&(!direct||l.address.toLowerCase()===q.toLowerCase())).map(l=>({
  kind,imageUrl:l.imageUrl,cap:l.marketCapUsd,address:l.address.toLowerCase() as Address,symbol:l.symbol,name:l.name,usd:vault?l.value?.usd:l.priceUsd,change:vault?l.value?.change24hPct:l.change24hPct,
  count:l.legs?.length,quote:vault?"HYPE":l.quote?.symbol,quoteDecimals:vault?18:l.quote?.decimals,pool:filled(l.pool),volume:l.volume24hUsd
 }));
 if(!vault&&q&&page===1){
  const list=await searchCatalog(q,signal).catch(()=>[]);
  for(const item of list as (Listing&{kind:string;usd?:number})[]){
    if(item.blocked||item.kind==="composite"||(!building&&item.address===wrap)||direct&&q.toLowerCase()!==item.address)continue;
    const listed=result.find(l=>l.address===item.address);
    if(listed){listed.digits=item.decimals;listed.imageUrl??=item.imageUrl;continue}
    result.push({kind,imageUrl:item.imageUrl,address:item.address,symbol:item.symbol,name:item.name,usd:item.usd,digits:item.decimals});
  }
 }
 return {result,more};
}
const abi=parseAbi(["function symbol() view returns(string)","function decimals() view returns(uint8)","function assets() view returns(address[])","function claimMask() view returns(uint256)"]);
const clean=(l:Listing):Pool[]=>{
 if(l.blocked)throw Error("Montra blocked this asset.");
 if(l.address===wrap)return [];
 pathFor(l);
 return l.route!.hops.map(({currency0,currency1,fee,tickSpacing,hooks})=>({currency0,currency1,fee,tickSpacing,hooks}));
};
export async function resolveMarket(client:PublicClient,m:Market,blockNumber:bigint,viaBasket=false){
 const address=m.address;
 if(!isAddress(address)||address===zeroAddress||address!==address.toLowerCase())throw Error("Invalid market address.");
 const [symbol,decimals,registered]=await Promise.all([
   client.readContract({address,abi,functionName:"symbol",blockNumber}),
   client.readContract({address,abi,functionName:"decimals",blockNumber}),
   client.readContract({address:factory,abi:vaultAbi,functionName:"isComposite",args:[address],blockNumber})
 ]);
 if(symbol!==m.symbol||!symbol||symbol.length>48||decimals>36||registered!==(m.kind==="composite"))throw Error("On-chain asset identity changed. Select the correct market.");
 if(!registered){
   const l=(await searchCatalog(address)).find(t=>t.address===address);
   if(!l||l.symbol!==symbol||l.decimals!==decimals||l.address===wrap)throw Error("No verified Montra swap for this asset.");
   return {decimals,venue:clean(l)};
 }
 const d=await marketData<Vault>("composites/"+address);
 if(d.address!==address||d.factory?.toLowerCase()!==factory||d.barred||d.symbol!==symbol||decimals!==18)throw Error("Unexpected Montra vault. Trade paused.");
 const pool=d.pools.find(p=>p.poolId===d.pool?.poolId);
 if(!viaBasket&&m.pool&&!pool)throw Error("The selected pool is no longer listed. Refresh the market or choose Via basket.");
 if(!viaBasket&&pool){
   const {fee,tickSpacing,poolId}=pool;
   const venue=clean({address,symbol,name:d.name,decimals,rewardAsset:null,route:{hops:[{currency0:zeroAddress,currency1:address,fee,tickSpacing,poolId,hooks:zeroAddress}]}});
   return {decimals,venue};
 }
 const [assets,mask]=await Promise.all([client.readContract({address,abi,functionName:"assets",blockNumber}),client.readContract({address,abi,functionName:"claimMask",blockNumber})]);
 if(!assets.length||assets.length>16||mask!==BigInt(d.claimMask)||assets.length!==d.recipe.length||assets.some((a,i)=>a.toLowerCase()!==d.recipe[i].address))throw Error("Vault recipe changed. Refresh.");
 return {decimals,recipe:d.recipe,routes:d.recipe.map(clean)};
}

