import {useState,useEffect,useRef} from "react";
import {extraAssets,searchCatalog,type Listing,wrap} from "../catalog";
import {discover,type Market} from "../markets";
import {short} from "../data";
import {Coin,compactUSD} from "./Coin";

export function Catalog({items,onChange,busy,checking}:{checking:(v:boolean)=>void;items:Listing[];onChange:(a:Listing[])=>void;busy:boolean}){
 const [text,search]=useState(""),[list,set]=useState<Market[]>([]),[message,status]=useState("");
 const [pending,check]=useState(""),job=useRef(0);
 const extras=extraAssets(items),count=items.length+extras.length;
 useEffect(()=>{
   const ac=new AbortController();
   set([]);status("Loading markets…");
   let timer=window.setTimeout(refresh,text?290:0);
   async function refresh(){
     try{
       const signal=AbortSignal.any([ac.signal,AbortSignal.timeout(11000)]);
       const {result}=await discover("token",text,1,signal,true);
       if(ac.signal.aborted)return;
       set(result);status(result.length?"":"No match. Try the full contract address.");
     }catch{if(!ac.signal.aborted)status("Montra unavailable. Retrying…")}
     if(!ac.signal.aborted)timer=window.setTimeout(refresh,30000);
   }
   return ()=>{clearTimeout(timer);ac.abort();job.current++;checking(false)};
 },[text]);
 async function add(m:Market){
   const id=++job.current;
   check(m.address);checking(true);
   try{
     const l=(await searchCatalog(m.address)).find(x=>x.address===m.address);
     if(job.current!==id)return;
     if(!l||l.blocked||l.symbol!==m.symbol){status("Montra has no matching eligible asset at that address.");return}
     const next=[...items,{...l,imageUrl:m.imageUrl??l.imageUrl}];
     if(next.length+extraAssets(next).length>16){status("This asset and its rewards exceed 16 slots.");return}
     status("");onChange(next);search("");
   }catch{if(job.current===id)status("Couldn’t verify this asset. Try again.")}
   finally{if(job.current===id){check("");checking(false)}}
 }
 return <div className="montra-search">
   <div className="line"><strong>Montra assets</strong><b>{count} / 16 slots</b></div>
   <input type="search" aria-label="Search Montra assets" disabled={busy||!!pending} placeholder="Name, ticker or contract address" value={text} onChange={e=>search(e.target.value)}/>
   <div className="line"><strong>{text?"Search results":"Trending on Montra"}</strong><small>Market cap · 24h change</small></div>
   {message&&<p role="status">{message}</p>}
   <div className="catalog-results" key={text}>{list.map(l=>{
     const added=items.some(x=>x.address===l.address),x=l.change;
     return <button key={l.address} disabled={busy||!!pending||added} onClick={()=>void add(l)}>
       <Coin token={l}/><span className="asset-text"><b>{l.symbol}</b> {l.name}<small>{l.address}</small></span>
       <span className="asset-cap">{compactUSD(l.cap)}<small className={x==null?"":x>=0?"pos":"neg"}>{x==null?"—":(x>=0?"+":"")+x.toFixed(2)+"%"}</small></span>
       <strong>{added?"Added":pending===l.address?"…":"+ Add"}</strong></button>;
   })}</div>
   <p>Check the contract before adding. Names and logos can repeat.</p>
   {items.length>0&&<div className="line"><strong>Your basket</strong><button disabled={busy||!!pending} onClick={()=>onChange([])}>Clear all</button></div>}
   {items.map(l=><button className="chosen" disabled={busy||!!pending} aria-label={"Remove "+l.symbol} key={l.address} onClick={()=>onChange(items.filter(k=>k.address!==l.address))}>
     <Coin token={l}/><span className="asset-text"><b>{l.symbol}</b> {l.name}<small>{l.address}</small></span><strong>×</strong></button>)}
   {extras.length>0&&<p>Reward slots · {extras.map(a=>a===wrap?"WHYPE":a==="0xe45a355d9e9cad2ad85f2d03e3ee3102a036acf0"?"KNTQ":short(a)).join(", ")} · 1,000,000 base units each.</p>}
   {items.length>0&&<p>Changing assets resets weights and quantities.</p>}
 </div>
}
