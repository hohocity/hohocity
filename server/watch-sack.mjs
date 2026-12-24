// Read-only cron worker. Uses the creator's launch list, never a ticker search.
import {readFileSync,writeFileSync,renameSync,existsSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
export const creator="0x48452e9289b9d8dcc3ab7b60bfa4306546aa9325";
const composite="0x9671f16fdd4032480d3a5aeb3669aa9fa34707ee";
const api="https://api.montramarkets.xyz/api/";
const lower=a=>String(a).toLowerCase();
const ticker=t=>/^\$?sack$/i.test(t.symbol);
async function json(url,init){
 const res=await fetch(url,{...init,signal:AbortSignal.timeout(10000)});
 if(!res.ok)throw Error("Upstream "+res.status);
 return res.json()
}
const read=p=>json(api+p);
async function rpc(method,params=[]){
 const result=await json("https://rpc.montramarkets.xyz",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({jsonrpc:"2.0",id:1,method,params})});
 if(result.error)throw Error("Chain data unavailable");return result.result
}
export async function detect(previous,request=read,chain=rpc){
 let addr=previous?.address;
 if(!addr){
  const result=await request("wallets/"+creator+"/launches?page=1");
  if(result.total===0&&result.tokens?.length===0)return null;
  const rows=result.tokens.filter(t=>lower(t.creator)===creator&&ticker(t));
  if(rows.length!==1||result.pages>1)throw Error("No unique launch");
  addr=lower(rows[0].address)
 }
 if(!/^0x[a-f0-9]{40}$/.test(addr)||addr===composite||/^0x0+$/.test(addr))throw Error("Bad address");
 const v=await request("tokens/"+addr);
 if(lower(v.creator)!==creator||!ticker(v)||lower(v.address)!==addr||!/^0x[a-f0-9]{64}$/i.test(v.launchTx)||previous&&previous.launchTx!==v.launchTx)throw Error("Identity mismatch");
 const [id,receipt,head,symbol,dec]=await Promise.all([chain("eth_chainId"),chain("eth_getTransactionReceipt",[v.launchTx]),chain("eth_blockNumber"),chain("eth_call",[{to:addr,data:"0x95d89b41"},"latest"]),chain("eth_call",[{to:addr,data:"0x313ce567"},"latest"])]);
 if(Number(id)!==99901||receipt?.status!=="0x1"||lower(receipt.from)!==creator||lower(receipt.transactionHash)!==lower(v.launchTx)||!receipt.logs.some(l=>lower(l.address)===addr)||Number(head)-Number(receipt.blockNumber)<6)throw Error("Launch pending verification");
 if(symbol.slice(2,66)!=="20".padStart(64,'0')||Number('0x'+symbol.slice(66,130))!==v.symbol.length||symbol.slice(130,130+2*v.symbol.length)!==Buffer.from(v.symbol).toString('hex')||Number(dec)!==18)throw Error("On-chain identity mismatch");
 const {name,symbol:label,priceUsd,marketCapUsd,holders,volume24hUsd,change24hPct,launchTx,imageUrl,recipient,recipientKind,poolId,barred}=v;
 return {address:addr,name,symbol:label,creator,priceUsd,marketCapUsd,holders,volume24hUsd,change24hPct,launchTx,launchBlock:Number(receipt.blockNumber),imageUrl,recipient,recipientKind,poolId,barred,quote:v.quote?.symbol,creatorFee:v.live?.creatorFee,claimable:v.live?.creatorClaimable,hook:v.pool?.hook}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const path=process.argv[2],prior=existsSync(path)?JSON.parse(readFileSync(path,"utf8")):{};
 let result={...prior,creator,checked:Date.now(),status:"unavailable"};
 try{
  // Montra limits how often it answers. Ask again before calling the coin unavailable.
  let token;for(let n=0;;n++)try{token=await detect(prior.token);break}catch(e){if(n===3)throw e;await new Promise(r=>setTimeout(r,2500*(n+1)))}
  result={...result,status:token?"verified":"waiting",token,asOf:Date.now()}
 }catch(e){
  console.error(e.message);
  // A busy network is not news about the coin. Keep the last answer, with its old time, while it is under four minutes old.
  // Readers refuse anything older. A real mismatch still takes the coin down at once.
  const busy=/^(Upstream|Chain data)|fetch failed|timeout|aborted/i.test(e.message);
  if(busy&&prior.status==="verified"&&prior.token&&Date.now()-prior.asOf<240000)result.status="verified"
 }
 writeFileSync(path+".tmp",JSON.stringify(result));renameSync(path+".tmp",path);
 console.log(new Date().toISOString(),result.status,result.token?.address??"")
}
