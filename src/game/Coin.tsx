import {useState} from "react";
import config from "../elysium.json";

const compact=new Intl.NumberFormat("en-US",{notation:"compact",style:"currency",currency:"USD",maximumFractionDigits:2});
export const compactUSD=(n?:number)=>n==null||!Number.isFinite(n)?"—":compact.format(n);
export function Coin({token}:{token:{symbol:string;address:string;imageUrl?:string}}){
 const [failed,fail]=useState("");
 const url=token.address===config.sack?"/game/sack.webp":token.imageUrl?.startsWith("https://api.montramarkets.xyz/")?token.imageUrl:"";
 return <i className="coin-icon" aria-hidden="true">{url&&failed!==url?
   <img src={url} loading="lazy" decoding="async" referrerPolicy="no-referrer" alt="" onError={()=>fail(url)}/>:token.symbol.slice(0,2)}</i>
}
