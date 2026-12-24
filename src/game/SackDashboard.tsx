import {useEffect,useState,useRef} from "react";
import {formatEther} from "viem";
import {useOfficial,officialCreator,Seal,type RecordRow} from "./official";
import {short} from "../data";
import {compactUSD} from "./Coin";
import "./sack.css";

function Sky(){
 const canvas=useRef<HTMLCanvasElement>(null);
 useEffect(()=>{
  const el=canvas.current!,ctx=el.getContext("2d");if(!ctx)return;
  const mq=matchMedia("(prefers-reduced-motion: reduce)");
  let frame=0,last=0;
  const stars=Array.from({length:145},()=>[Math.random(),Math.random(),Math.random()]);
  function paint(ms:number){
   if(!mq.matches)frame=requestAnimationFrame(paint);
   if(!mq.matches&&ms-last<33)return;
   last=ms;
   const w=el.clientWidth,h=el.clientHeight;if(w!==el.width||h!==el.height){el.width=w;el.height=h}
   const t=ms/1000;
   ctx!.clearRect(0,0,w,h);
   for(const [a,b,r] of stars){
    const x=(a*w+Math.sin(t*.43+7*b)*18+w)%w,y=(b*h+t*(13+49*r))%h;
    ctx!.beginPath();ctx!.fillStyle="rgba(255,246,228,"+(.19+.62*r)+")";ctx!.arc(x,y,.48+r*r*1.71,0,6.284);ctx!.fill()
   }
   for(let i=0;i<4;i++){
    let p=(t*.087+i*.28)%1;
    const x=w*(p*1.6-.24),y=h*(.24+i*.082-p*.34);
    const g=ctx!.createLinearGradient(x-95,y+22,x,y);g.addColorStop(0,"#ffe6af00");g.addColorStop(1,"#ffedbbbc");
    ctx!.beginPath();ctx!.moveTo(x-95,y+22);ctx!.lineTo(x,y);ctx!.strokeStyle=g;ctx!.stroke()
   }
  }
  const reset=()=>{cancelAnimationFrame(frame);paint(performance.now())};
  mq.addEventListener("change",reset);reset();return()=>{cancelAnimationFrame(frame);mq.removeEventListener("change",reset)}
 },[]);
 return <canvas aria-hidden="true" ref={canvas}/>
}
const labels=["All","Buyback","Burn","Distribution","Claim","Conversion","Redemption","Gas"] as const;
export default function Dashboard(){
 const info=useOfficial(),v=info.token;
 const [tab,select]=useState<string>("All"),[ledger,set]=useState<{vault:string;paused?:boolean;pending?:number;totals?:{burned:string;shares:string;spent:string;waiting:string;gas:string};rows:RecordRow[]}>(),[copied,mark]=useState("");
 useEffect(()=>{
  if(!v){set(undefined);return;}
  const c=new AbortController();
  fetch("/sack-ledger.json",{signal:c.signal,cache:"no-store"}).then(r=>r.json()).then(d=>{
   if(d.token===v.address&&/^0x[a-f0-9]{40}$/i.test(d.vault)&&Array.isArray(d.rows))set(d)
  }).catch(()=>set(undefined));return()=>c.abort()
 },[v]);
 const rows=ledger?.rows.filter(r=>/^0x[a-f0-9]{64}$/i.test(r.tx)&&(tab==="All"||r.type===tab))??[];
 const addr=v?.address??officialCreator;
 useEffect(()=>{mark("")},[addr]);
 const status=v?"Official token":info.status==="waiting"?"Awaiting launch":info.status==="loading"?"Checking launch":"Verification unavailable";
 return <main className="sack-page"><div className="sack-inner">
 <nav><a href="/">✧　HO HO CITY</a><a href="/?market">SACK Exchange ↗</a></nav>
 <section className="sack-sky"><div aria-hidden="true" className="boreal"/><Sky/>
 <div className="token-lockup"><small>MONTRA　 /　 ELYSIUM</small>
 <h1>$SACK {v&&<Seal/>}</h1>
 <p>{status}{info.asOf&&"　·　"+new Date(info.asOf).toLocaleTimeString()}</p>
 <button title={addr} onClick={async()=>{try{await navigator.clipboard.writeText(addr);mark("Copied")}catch{mark(addr)}}}>{v?"Token contract":"Launch wallet"}　{copied||short(addr)+" ⧉"}</button>
 {v&&!v.barred&&<a className="btn-foil" href="/?market&official">Trade $SACK ↗</a>}
 </div></section>
 <section className="sack-tape">{[["Token price",v?.usd!=null?"$"+v.usd.toLocaleString("en-US",{maximumSignificantDigits:6}):"—"],["24h change",v?.change!=null?(v.change>0?"+":"")+v.change.toFixed(2)+"%":"—"],["Market cap",compactUSD(v?.cap)],["24h volume",compactUSD(v?.volume)],["Holders",v?.holders?.toLocaleString()??"—"],["Creator fee",v?.creatorFee!=null?v.creatorFee/10000+"%":"Pending"]].map(([a,b])=><div key={a}>{a}<b>{b}</b></div>)}</section>
 <div className="sack-pair">
 <article><small>01　 /　 BUYBACK POLICY</small><h2>Where the fees go</h2>
 <p>Creator fees and the 1% exchange cut meet in one vault. Every hour, after network fees, a round splits the HYPE in two.</p>
 <div className="halves"><div><b>50%</b>Buys $SACK and burns it</div><div><b>50%</b>Mints Santa’s Sack <a href="/?market">#44 ↗</a> for $SACK holders</div></div>
 </article>
 <article><small>02　 /　 DISTRIBUTIONS</small><h2>Baskets for holders</h2>
 <p>Hold $SACK and your wallet receives Santa’s Sack shares, in proportion to your balance when the round starts. No claiming, no staking.</p>
 {ledger?.totals&&<><div className="sack-state"><span>$SACK burned</span><strong>{Number(ledger.totals.burned).toLocaleString("en-US",{maximumSignificantDigits:6})}</strong></div>
 <div className="sack-state"><span>Baskets sent to holders</span><strong>{Number(ledger.totals.shares).toLocaleString("en-US",{maximumSignificantDigits:5})}</strong></div>
 <div className="sack-state"><span>Waiting for the next round</span><strong>{Number(ledger.totals.waiting).toFixed(4)} HYPE</strong></div>
 <div className="sack-state"><span>Paid for network fees</span><strong>{Number(ledger.totals.gas).toFixed(4)} HYPE</strong></div></>}
 <div className="sack-state"><span>Settlement</span><strong>{ledger?ledger.paused?"Paused":ledger.pending?ledger.pending+" batches left":"Tracking vault":"Inactive"}</strong></div>
 <div className="sack-state"><span>Creator fees claimable</span><strong>{v?.quote==="HYPE"&&v.claimable&&/^\d+$/.test(v.claimable)?formatEther(BigInt(v.claimable))+" HYPE":"—"}</strong></div>
 </article></div>
 <article className="sack-ledger"><small>03　 /　 TRANSACTIONS</small><h2>On-chain activity</h2>
 <div className="sack-filters">{labels.map(x=><button key={x} onClick={()=>select(x)} aria-pressed={x===tab}>{x==="All"||x==="Gas"?x:x+"s"}</button>)}</div>
 {!rows.length&&<p>{ledger?"No matching receipts.":"Confirmed fee claims, burns and payouts will appear here once the vault is connected."}</p>}
 {rows.map(r=><div className="sack-state" key={r.tx+r.type}><span>{new Date(r.at).toLocaleDateString()}　{r.type} · #{r.round}</span><b>{r.amount}{r.holders?" · "+r.holders+" recipients":""}</b><a href={"/?tx="+r.tx}>{short(r.tx)} ↗</a></div>)}
 {v&&<a href={"/?tx="+v.launchTx}>Launch transaction ↗</a>}
 </article>
 <details className="sack-notes"><summary>How payouts work</summary>
 <p>A round can run every hour. Quiet hours wait until the fees are worth the network cost and join the next round. The worker’s gas is paid from the fees, within limits the owner sets. In one transaction the vault records every balance, buys and burns $SACK, then mints baskets at the value of the tokens inside them. Pool liquidity, the vault and the burn address are excluded. Baskets go out in groups of up to 32 wallets. Very small amounts add up for you until they are worth sending.</p>
 <p>The owner can pause the vault and, with no payout running, withdraw what is inside. The contract has had no independent audit.</p>
 <p>The keeper unwraps WHYPE, redeems Montra shares and converts supported fees to HYPE. It retries assets with missing routes or insufficient liquidity. Rounds wait for a complete holder list, enough gas and acceptable prices.</p></details>
 <footer>$SACK is the Ho Ho City token. Santa’s Sack #44 is a separate Montra composite. {v?"":"Only a verified launch from the designated wallet will be listed."}</footer>
 </div></main>
}
