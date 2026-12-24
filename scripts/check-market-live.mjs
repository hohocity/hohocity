// Read-only public RPC checks, never send, approve or request a wallet.
import {review,pub} from "../src/wallet.ts";
import {parseEther} from "viem";
import {six} from "../src/router.ts";
const account="0x62d69839565726f9bdb1c3822bf95e3a0765da26";
for(const [mode,side] of [["Create","Buy"],["SACK","Buy"],["Split","Buy"],["SACK","Sell"],["SACK","Redeem"],["Token","Buy"]]){
 try{
  const r=await review({account,mode,side,amount:parseEther("0.006"),symbol:"BLOB",ticker:"NOEL",bps:100,weights:six.map(t=>t.w*100)});
  await pub.call({...r.call,account});console.log(mode,side,"PASS",r.action, r.approval?"allowance check only":"full simulation");
 }catch(e){console.log(mode,side,"CHECK", (e.shortMessage??e.message).slice(0,145),e.details?.slice(0,135));process.exitCode=1}
}
