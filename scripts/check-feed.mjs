// Standalone feed integration test. No remote traffic, real wallets or production DB.
import assert from "node:assert/strict";
import {copyFileSync,mkdtempSync,readFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {once} from "node:events";
import {Server} from "node:http";
const dir=mkdtempSync(join(tmpdir(),"winter-feed-"));
copyFileSync("server/config.json",join(dir,"config.json"));
const cfg=JSON.parse(readFileSync("server/config.json"));
process.env.NP_DIR=dir;process.env.NP_PORT="0";
const token=cfg.legs.find(l=>l.s==="BLOB").a;
const now=Date.now(),buyer="0x"+"1".repeat(40),hash="0x"+"a".repeat(64),blockHash="0x"+"f".repeat(64);
const transfer="0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const pad=a=>"0x"+a.slice(2).padStart(64,"0");
const testTrade={t:now,block:100,id:1,isBuy:true,trader:buyer,sender:buyer,tokenAmount:"10000000000000000000",quoteAmount:"2000000000000000000",txHash:hash};
const log={transactionHash:"0x"+"b".repeat(64),logIndex:"0x01",blockHash,address:token,topics:[transfer,pad(buyer),pad("0x0")],data:"0x56BC75E2D63100000"};
const rpc={
  eth_blockNumber:"0x927c1",eth_getBlockByHash:{timestamp:"0x"+Math.floor(now/1000-3600).toString(16)},
  eth_getTransactionByHash:{to:"0xa13f7611115752deb2b13813bdde16a5073e4b45",from:buyer,input:"0x1234484f484f484f4c44",value:"0x1",blockHash},
  eth_getTransactionReceipt:{transactionHash:hash,blockNumber:"0x64",status:"0x1",blockHash,logs:[{...log,topics:[transfer,pad("0x0"),pad(buyer)]}]}
};
const txMint="0x"+"7".repeat(64),txSold="0x"+"8".repeat(64);
const activity=["buy","harvest","sell"].map((kind,i)=>({kind,id:"101:"+i,block:101,composite:cfg.sack,t:now,shares:"1000000000000000000",txHash:i===2?txSold:txMint}));
const localFetch=global.fetch;
global.fetch=async(url,opts)=>{
  const u=new URL(url);
  if(opts?.method==="POST"){
    const {method,params}=JSON.parse(opts.body);
    if(method==="eth_getTransactionReceipt"&&[txMint,txSold].includes(params[0])){
      const topics=params[0]===txMint?[transfer,pad("0x0"),pad(buyer)]:[transfer,pad(buyer),pad("0x0")];
      return Response.json({result:{transactionHash:params[0],blockNumber:"0x65",status:"0x1",logs:[{address:cfg.sack,topics,data:"0xde0b6b3a7640000"}]}});
    }
    const result=method==="eth_getLogs"?(params[0].topics[0]===transfer?[log]:[]):rpc[method];
    return Response.json({result});
  }
  if(u.pathname.endsWith("/activity"))return Response.json({activity});
  if(u.pathname.endsWith("/trades"))return Response.json({trades:u.pathname.includes(token)?[
    {...testTrade,id:4,passThrough:true,txHash:"0x"+"e".repeat(64)},
    {...testTrade,id:3,t:now+600000,txHash:"0x"+"c".repeat(64)},
    {...testTrade,id:2,t:now-3600000,txHash:"0x"+"d".repeat(64)},testTrade,testTrade
  ]:[]});
  return Response.json({symbol:"BLOB",quote:{usd:5,decimals:18,symbol:"HYPE"},priceUsd:1});
};
const listen=Server.prototype.listen;
let server;
Server.prototype.listen=function(...args){server=this;return listen.apply(this,args)};
try{
  await import("../server/feed.mjs");
  if(!server.listening)await once(server,"listening");
  const read=async path=>(await localFetch("http://127.0.0.1:"+server.address().port+"/api/np/"+path)).json();
  let events=[];
  for(let i=0;i<60;i++){
    await new Promise(r=>setTimeout(r,150));
    const body=await read("events?after=0");events=body.events;
    if(body.tradesAt&&body.sackAt)break;
  }
  assert.equal(events.length,3);
  assert.equal(events.filter(e=>e.tx===txMint).length,1);
  assert.equal(events.find(e=>e.tx===txMint).kind,"mint");
  assert.equal(events.find(e=>e.tx===txSold).x.raw,"sell");
  events=events.filter(e=>e.kind==="buy");
  assert.equal(events[0].tx,hash);assert.equal(events[0].usd,10);
  assert.equal(events[0].wallet,buyer);
  const state=await read("state");
  assert.deepEqual(state.builds,[hash]);
  assert.equal(state.counts.find(x=>x.kind==="burn").c,1);
  assert.equal(state.counts.find(x=>x.kind==="buy").c,2);
  console.log("Feed passed. Old burn with missing timestamp retained only in history. Future, stale, duplicate and intermediate trades suppressed. One confirmed village build.");
  process.exit(0);
}catch(e){console.error(e);process.exit(1)}
