import {useEffect,useState} from "react";
import {pub} from "../wallet";
import {formatEther,type Hash,type TransactionReceipt} from "viem";
export function Receipt({hash}:{hash:Hash}){
  const [r,set]=useState<TransactionReceipt>(),[status,message]=useState("Reading the Elysium receipt…");
  useEffect(()=>{pub.getTransactionReceipt({hash}).then(set).catch(()=>message("Receipt unavailable. Check the transaction hash and try again."))},[hash]);
  return <div className="shop"><div className="shop-card" style={{display:"block",padding:32,maxWidth:600,overflowWrap:"anywhere"}}>
    <div className="kicker">Montra · Elysium 99901</div><h2>{r?r.status==="success"?"Confirmed":"Reverted":status}</h2>
    <p>{hash}</p>{r&&<><p>Block {String(r.blockNumber)}</p><p>From {r.from}</p><p>To {r.to}</p>
      <p>Gas paid {formatEther(r.gasUsed*r.effectiveGasPrice)} HYPE</p><p>{r.logs.length} log entries</p></>}
    <a className="btn-foil" href="/?market">SACK Exchange</a>
  </div></div>
}
