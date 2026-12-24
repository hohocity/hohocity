import {useEffect,useState,useRef} from "react";
import {isAddress,parseAbi,type Address} from "viem";
import {pub,SACK_ADDRESS} from "../wallet";
import {six} from "../router";
import {makeReport,paintCard,type Report} from "./verdictArt";
import {get} from "../data";

const abi=parseAbi(["function balanceOf(address owner) view returns(uint256)"]);
export function Verdict({initial}:{initial?:string}){
  const [address,change]=useState(initial??get().wallet??"");
  const [status,message]=useState(""),[report,show]=useState<Report>(),[png,image]=useState("");
  const id=useRef(0);
  async function lookup(value:string){
    const wallet=value.trim(),job=++id.current;
    show(undefined);image("");
    if(!isAddress(wallet,{strict:false})){message("Enter a public Elysium address with 40 hex digits after 0x.");return}
    message("Checking seven balances on Elysium…");
    try{
      const blockNumber=await pub.getBlockNumber({cacheTime:0});
      const [sack,...assets]=await Promise.all([SACK_ADDRESS,...six.map(t=>t.a)].map(a=>pub.readContract({address:a as Address,abi,functionName:"balanceOf",args:[wallet.toLowerCase() as Address],blockNumber})));
      const stats=makeReport(wallet.toLowerCase(),blockNumber.toString(),sack,six.filter((_,i)=>assets[i]>0n).map(t=>t.s));
      const c=document.createElement("canvas");await paintCard(c,stats);
      if(job===id.current){image(c.toDataURL("image/png"));show(stats);message("")}
    }catch{if(job===id.current)message("Couldn’t verify the balances. Try again shortly.")}
  }
  useEffect(()=>{if(initial)void lookup(initial);return ()=>{id.current++}},[initial]);
  return <section className="verdict">
    <h2 className="m-h">Santa’s verdict</h2>
    <p>Hold SACK or any one of the six basket tokens to make the Nice list. An empty basket lands on the Naughty list. Just for fun.</p>
    <form onSubmit={e=>{e.preventDefault();void lookup(address)}}>
      <input aria-label="Public wallet address" placeholder="0x… public wallet" value={address} onChange={e=>{id.current++;change(e.target.value);show(undefined);message("");image("")}}/>
      <button className="btn-foil">Check the list</button>
    </form>
    <span role="status">{status}</span>
    <img src={png||"/share.jpg"} width="1200" height="630" alt={report?(report.nice?"Nice":"Naughty")+" list · "+report.sack+" SACK · "+report.held+" of six tokens held":"Ho Ho City, North Pole"}/>
    {report&&<><small>Posting creates a public snapshot with your shortened address, balances and block. X opens a draft for you to review.</small>
      <div><form method="post" action="/v/publish" target="_blank" rel="noopener">
        <input type="hidden" name="wallet" value={report.wallet}/><input type="hidden" name="block" value={report.block}/>
        <button type="submit" className="btn-foil">Post on X ↗</button></form>
      <a className="btn-line" href={png} download="santas-verdict.png">Save PNG</a></div></>}
  </section>
}
