import {Seal,type Official} from "./official";
import {useEffect,useState,type ReactNode} from "react";
import {discover,type Market} from "../markets";
import {short} from "../data";
import {Coin,compactUSD} from "./Coin";
const key="np.starredMarkets";
const initial=()=>{try{const a=JSON.parse(localStorage.getItem(key)??"[]");return Array.isArray(a)?a.filter(x=>typeof x==="string").slice(0,100):[]}catch{return []}};
const usd=(n?:number)=>n==null?"—":"$"+Number(n).toLocaleString("en-US",{maximumSignificantDigits:6});
export function MarketBook({children,pick,selected,busy,official}:{official?:Official;children:ReactNode;pick:(m:Market)=>void;selected:string;busy:boolean}){
 const [tab,view]=useState<"token"|"composite"|"basket">("token"),[query,search]=useState(""),[page,turn]=useState(1);
 const [rows,write]=useState<Market[]>([]),[more,next]=useState(false),[status,label]=useState("");
 const [pins,pin]=useState<string[]>(initial);
 useEffect(()=>{
  if(tab==="basket")return;
  const ac=new AbortController();let id=0;
  write([]);next(false);label("Loading markets…");
  const pull=async()=>{
   try{
    const {result,more}=await discover(tab,query,page,ac.signal);
    if(ac.signal.aborted)return;
    write(result); next(more);label(result.length?"":"No match. Try a full contract address.");
   }catch{if(!ac.signal.aborted)label("Montra unavailable. Try again or use the SACK list.")}
   if(!ac.signal.aborted)id=window.setTimeout(pull,30000);
  };
  id=window.setTimeout(pull,query?310:0);
  return ()=>{ac.abort();clearTimeout(id)};
 },[tab,query,page]);
 return <div className="directory">
  <div className="shop-chips">{(["token","composite","basket"] as const).map(t=><button disabled={busy} key={t} aria-pressed={t===tab} onClick={()=>{view(t);search("");turn(1)}}>{t==="token"?"Tokens":t==="basket"?"SACK six":"Composites"}</button>)}</div>
  {tab==="basket"?children:<>
   <div className="market-filter"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><circle cx="10" cy="10" r="7"/><path d="m15 15 7 7"/></svg><input type="search" autoComplete="off" placeholder={tab==="token"?"Find token or paste contract":"Find composite or paste contract"} aria-label="Search markets" value={query} onChange={e=>{turn(1);search(e.target.value)}}/>
   {(more||page>1)&&<><button aria-label="Previous markets" disabled={page<=1} onClick={()=>turn(page-1)}>‹</button><button aria-label="More markets" disabled={!more} onClick={()=>turn(page+1)}>›</button></>}</div>
   <div className="market-head"><span>{tab==="token"&&!query?"Trending":"Market"}</span><span>{tab==="token"?"USD / Cap":"USD"}</span><span>24h</span></div>
   <div className="listings" key={tab+page+query}>
    {official&&tab==="token"&&page===1&&(!query||[official.address,official.name,"$sack"].some(s=>s?.toLowerCase().includes(query.trim().toLowerCase())))&&<button className="sack-pin" disabled={busy||official.barred} onClick={()=>pick(official)}><Coin token={official}/><span>$SACK <Seal/><small>Ho Ho City</small></span><span>{usd(official.usd)}<small>{compactUSD(official.cap)}</small></span></button>}
    {status&&<p role="status">{status}</p>}
    {rows.filter(m=>!(official&&m.address===official.address&&page===1&&!query)).sort((a,b)=>Number(pins.includes(b.address))-Number(pins.includes(a.address))).map(m=>{
      const on=pins.includes(m.address),x=m.change;
      return <div key={m.address} className="listing">
       <button className="star-market" aria-label={"Pin "+m.symbol} aria-pressed={on} onClick={()=>{
         const list=on?pins.filter(p=>p!==m.address):[m.address,...pins].slice(0,100);
         pin(list);try{localStorage.setItem(key,JSON.stringify(list))}catch{}
       }}>{on?"★":"☆"}</button>
       <button title={(m.name??m.symbol)+" · "+m.address} disabled={busy} aria-pressed={selected===m.address} onClick={()=>pick(m)}>
        <span className="coin-id"><Coin token={m}/><span><b>{m.symbol}</b><small>{short(m.address)} {m.kind==="composite"?(m.pool?"· Pool":"· Basket"):""}</small></span></span>
        <span>{usd(m.usd)}{tab==="token"&&<small>{compactUSD(m.cap)}</small>}</span><span className={x==null?"":x>=0?"pos":"neg"}>{x==null?"—":(x>=0?"+":"")+Number(x).toFixed(1)+"%"}</span>
       </button>
      </div>
    })}
   </div>
  </>}
 </div>
}
