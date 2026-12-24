import {useState,useEffect} from "react";
import type {Address} from "viem";
import type {Market} from "../markets";
import cfg from "../elysium.json";
export const officialCreator="0x48452e9289b9d8dcc3ab7b60bfa4306546aa9325";
export type Official=Market&{poolId?:string;creator:string;launchTx:string;launchBlock:number;holders:number;priceUsd?:number;marketCapUsd?:number;volume24hUsd?:number;change24hPct?:number;barred?:boolean;recipient?:string;quote?:string;creatorFee?:number;claimable?:string};
export type Notice={status:string;asOf?:number;token?:Official};
export function useOfficial(active=true){
 const [info,update]=useState<Notice>({status:"loading"});
 useEffect(()=>{
  if(!active)return;
  const c=new AbortController();
  async function refresh(){
   try{
    const r=await fetch("/official-sack.json",{cache:"no-store",signal:AbortSignal.any([c.signal,AbortSignal.timeout(9000)])});
    const d=await r.json(),v=d.token;
    if(!r.ok||d.creator!==officialCreator||Date.now()-d.asOf>240000||d.asOf>Date.now()+240000)throw Error();
    if(d.status==="waiting"&&!v){update(d);return}
    if(d.status!=="verified"||v?.creator!==officialCreator||!/^0x[a-f0-9]{40}$/.test(v.address)||v.address===cfg.sack||!/^\$?sack$/i.test(v.symbol)||!/^0x[a-f0-9]{64}$/i.test(v.launchTx))throw Error();
    update({...d,token:{...v,kind:"token",digits:18,usd:v.priceUsd,cap:v.marketCapUsd,change:v.change24hPct,volume:v.volume24hUsd}})
   }catch{if(!c.signal.aborted)update({status:"unavailable"})}
  }
  void refresh();const timer=setInterval(refresh,30000);
  return()=>{c.abort();clearInterval(timer)}
 },[active]);return info
}
export function Seal(){return <svg className="official-seal" aria-label="Official Ho Ho City token" role="img" viewBox="0 0 24 24"><path fill="currentColor" d="m12 1 3.1 1.9 3.6.3 1.5 3.4 2.5 2.6-.8 3.6.2 3.7-3.1 1.9-2.2 3-3.6-.2-3.6 1.1-2.8-2.4-3.3-1.5-.6-3.6L1 11.6l1.8-3.2.8-3.6 3.5-1.1L10 1.4Z"/><path d="m7.4 11.8 3.1 3.1 6.3-6.4" fill="none" stroke="#081522" strokeWidth="2.4" strokeLinecap="round"/></svg>}
export type RecordRow={type:"Buyback"|"Burn"|"Distribution"|"Claim"|"Conversion"|"Redemption"|"Gas";tx:Address|string;at:number;amount:string;holders?:number;round:string};

