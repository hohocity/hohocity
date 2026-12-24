import {useEffect,useState} from "react";
import {type Address,isAddress,formatUnits,erc20Abi} from "viem";
import {filled,marketData,type Market} from "../markets";
import {connect,pub,explorer} from "../wallet";
import {short,copy} from "../data";
import {Coin} from "./Coin";

type Asset={address:Address;symbol:string;imageUrl?:string;barred?:boolean;pool?:{reserveHype?:string}|null;value?:{usd?:number;trusted?:boolean};creator?:string;legs?:unknown[]};
type Holding=Omit<Asset,"value">&{balance:string;priceUsd?:number;valueUsd?:number;change24hPct?:number};
type Shares={held:{composite:Asset;balance:string;usd?:number}[];created:Asset[]};
type Trade={id:string;symbol:string;token:string;t:number;isBuy:boolean;txHash:string};
type Position={market:Market;balance:string;usd?:number;blocked?:boolean};
const money=(v?:number)=>v==null||!Number.isFinite(v)?"—":v.toLocaleString("en-US",{style:"currency",currency:"USD",maximumFractionDigits:v<.01?6:2});
const qty=(s:string,d:number)=>Number(formatUnits(BigInt(s),d)).toLocaleString("en-US",{maximumSignificantDigits:8});
const index=(a:string)=>"hoho.launch."+a.toLowerCase();
function local(a:string):Address[]{
 try{return JSON.parse(localStorage.getItem(index(a))||"[]").filter((v:string)=>isAddress(v)).slice(0,50)}catch{return []}
}
export function saveLaunch(a:string,id:string){
 try{localStorage.setItem(index(a),JSON.stringify([...new Set([id,...local(a)])].slice(0,50)))}catch{}
}
function asMarket(c:Asset):Market{return {address:c.address.toLowerCase() as Address,symbol:c.symbol,kind:"composite",imageUrl:c.imageUrl,pool:filled(c.pool),quote:"HYPE",quoteDecimals:18,usd:c.value?.usd}}
const decimals=new Map<Address,number>();
async function readDigits(addr:Address){
 const cached=decimals.get(addr);
 if(cached!=null)return cached;
 const n=await pub.readContract({address:addr,abi:erc20Abi,functionName:"decimals"}).catch(()=>undefined);
 if(n!=null&&n<=36){decimals.set(addr,n);return n}
}
const tabs=["Positions","Created","History"] as const;
export function Portfolio({account,onConnect,pick}:{account:Address|null;onConnect:(a:Address)=>void;pick:(m:Market)=>void}){
 const [view,setView]=useState<typeof tabs[number]>("Positions"),[lookup,type]=useState(""),[watch,show]=useState<Address>(),[error,fail]=useState(""),[rev,reload]=useState(0);
 const who=account??watch;
 const [data,set]=useState<{address:string;positions:Position[];created:Asset[];history:Trade[];gas?:string;issues:string[];at:number}>();
 const d=data?.address===who?data:null;
 useEffect(()=>{
  if(!who)return;
  const address=who.toLowerCase(),base="wallets/"+address+"/",ctr=new AbortController();
  let pending=false;
  async function refresh(){
   if(pending||document.hidden)return;
   pending=true;
   const issues:string[]=[],signal=AbortSignal.any([ctr.signal,AbortSignal.timeout(30000)]);
   async function read<T,>(path:string,fallback:T):Promise<T>{
    for(let i=0;i<2&&!signal.aborted;i++){
     try{return await marketData<T>(base+path,signal)}
     catch{if(!i&&!signal.aborted)await new Promise(r=>setTimeout(r,850))}
    }
    issues.push(path.split("?")[0]);return fallback
   }
   try{
    const [first,shares,history,gas]=await Promise.all([read<{pages:number;holdings:Holding[]}>("holdings?page=1",{pages:0,holdings:[]}),read<Shares>("composites",{held:[],created:[]}),read<{trades:Trade[]}>("trades",{trades:[]}),pub.getBalance({address:address as Address}).catch(()=>{issues.push("HYPE");return undefined})]);
    const positions:Position[]=[],created=shares.created.filter(c=>isAddress(c.address)&&c.creator?.toLowerCase()===address);
    for(const {composite:c,balance,usd} of shares.held)if(isAddress(c.address)&&BigInt(balance)>0n){
     positions.push({market:asMarket(c),balance:qty(balance,18),usd:c.value?.trusted===false?undefined:usd,blocked:c.barred});
    }
    if(ctr.signal.aborted)return;
    if(shares.held.length||created.length||history.trades.length)set(old=>old?.address===who?old:{address:who!,positions:[...positions],created:[...created],history:history.trades,at:Date.now(),gas:gas===undefined?undefined:qty(String(gas),18),issues:["refreshing token balances…"]});
    const known=new Set(positions.map(p=>p.market.address));
    if(first.pages>10)issues.push("holdings after page 10");
    for(let page=1;page<=Math.min(first.pages,10);page++){
     const rows=page===1?first.holdings:(await read<{holdings:Holding[]}>("holdings?page="+page,{holdings:[]})).holdings;
     for(let i=0;i<rows.length;i+=6){
      if(signal.aborted)break;
      await Promise.all(rows.slice(i,i+6).map(async h=>{
       if(!isAddress(h.address)||BigInt(h.balance)<=0n)return;
       const addr=h.address.toLowerCase() as Address;
       if(known.has(addr))return;
       known.add(addr);
       const digits=await readDigits(addr);
       positions.push({market:{address:addr,symbol:h.symbol,imageUrl:h.imageUrl,kind:"token",digits,usd:h.priceUsd,change:h.change24hPct},balance:digits==null?"—":qty(h.balance,digits),usd:h.valueUsd,blocked:h.barred})
      }))
     }
    }
    const mine=local(address).filter(id=>!created.some(c=>c.address.toLowerCase()===id.toLowerCase()));
    for(const id of mine){
     const c=shares.held.find(h=>h.composite.address.toLowerCase()===id)?.composite??await marketData<Asset>("composites/"+id,signal).catch(()=>null);
     if(c?.address.toLowerCase()===id)created.push(c);else issues.push("saved launch "+short(id))
    }
    if(ctr.signal.aborted)return;
    if(signal.aborted)issues.push("slow response");
    positions.sort((a,b)=>(b.usd??0)-(a.usd??0));
    set(old=>({address:who!,positions,created,history:old&&old.address===who&&issues.includes("trades")?old.history:history.trades,gas:gas===undefined?undefined:qty(String(gas),18),issues,at:Date.now()}));fail("")
   }catch{if(!ctr.signal.aborted)fail("Refresh failed. Check Montra or try again.")}finally{pending=false}
  }
  void refresh();const id=setInterval(refresh,30000);return()=>{ctr.abort();clearInterval(id)}
 },[who,rev]);
 const total=d?.positions.reduce((n,p)=>n+(p.usd??0),0);
 return <section className="holdings">
 <div className="folio-head"><h3>Portfolio</h3>{who&&<><button onClick={()=>copy(who)}>{short(who)} ⧉</button>{!account&&<button onClick={()=>{show(undefined);set(undefined)}}>Change address</button>}<button onClick={()=>{fail("");reload(rev+1)}}>Refresh ↻</button></>}</div>
 {!who?<form onSubmit={e=>{e.preventDefault();if(isAddress(lookup.trim(),{strict:false})){fail("");show(lookup.trim().toLowerCase() as Address)}else fail("Enter a valid Elysium address.")}}>
 <p>See your positions, composite launches and recent trades.</p>
 <button type="button" className="btn-foil" onClick={()=>connect().then(onConnect).catch(()=>fail("Couldn’t connect. Check your wallet and try again."))}>Connect wallet</button>
 <label>Or view a public wallet<input aria-label="Public wallet" value={lookup} placeholder="0x…" onChange={e=>type(e.target.value)}/></label><button>View portfolio</button></form>:!d&&!error?<p role="status">Reading Montra positions…</p>:null}
 {error&&<p role="alert">{error}</p>}
 {d&&<>
 <div className="folio-stats"><div>Priced positions<strong>{d.positions.some(p=>p.usd!=null)?money(total):"—"}</strong></div><div>Available HYPE<strong>{d.gas??"—"}</strong></div><div>Composites created<strong>{d.issues.includes("composites")?"—":d.created.length}</strong></div></div>
 <small>{account?"Connected":"Read only"} · Montra estimates at {new Date(d.at).toLocaleTimeString()} · Excludes HYPE and unpriced positions</small>
 {d.issues.length>0&&<p role="status">Partial data · Unavailable {d.issues.join(", ")}</p>}
 <div className="shop-chips">{tabs.map(x=><button key={x} aria-pressed={view===x} onClick={()=>setView(x)}>{x}</button>)}</div>
 {view==="Positions"&&<>{d.positions.map(({market:m,usd,balance,blocked})=><div className="folio-row" key={m.address}>
 <Coin token={m}/><button onClick={()=>copy(m.address)}><b>{m.symbol}</b><small>{m.kind} · {short(m.address)} ⧉</small></button><div>{money(usd)}<small>{balance} {m.symbol}</small></div>
 <button disabled={blocked||m.kind==="token"&&m.digits==null} onClick={()=>pick(m)}>Trade ↗</button></div>)}{!d.positions.length&&!d.issues.length&&<p>No indexed positions for this wallet.</p>}</>}
 {view==="Created"&&<><p>Montra creator records and confirmed launches saved on this device. A one-time contract can appear as creator elsewhere.</p>
 {d.created.map(c=><div key={c.address} className="folio-row"><Coin token={c}/><a href={"https://composites.montramarkets.xyz/c/"+c.address} target="_blank" rel="noreferrer">{c.symbol} ↗<small>{short(c.address)}</small></a><div>{money(c.value?.usd)}<small>Per share</small></div><button disabled={c.barred} onClick={()=>pick(asMarket(c))}>Trade ↗</button></div>)}{!d.created.length&&!d.issues.length&&<p>No recorded launches.</p>}</>}
 {view==="History"&&<><p>{d.issues.includes("trades")?"Trade history unavailable. Any visible swaps are from the last successful refresh.":"Recent swaps indexed by Montra"}</p>{d.history.map(t=><div key={t.id} className="folio-row"><span className={t.isBuy?"pos":"neg"}>{t.isBuy?"Buy":"Sell"}</span><b>{t.symbol}</b><small>{new Date(t.t).toLocaleString()}</small>{explorer(t.txHash)?<a href={explorer(t.txHash)!} target="_blank" rel="noreferrer">Receipt ↗</a>:<button onClick={()=>copy(t.txHash)}>Copy tx</button>}</div>)}{!d.history.length&&!d.issues.length&&<p>No recent swaps.</p>}</>}
 </>}
 </section>
}
