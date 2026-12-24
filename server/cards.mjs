// Dedicated loopback renderer. No wallet keys, image uploads or browser-supplied amounts.
import {createServer} from "node:http";
import {readFile,writeFile,rename,statfs} from "node:fs/promises";
import {createHash} from "node:crypto";
import {createCanvas,GlobalFonts,loadImage} from "@napi-rs/canvas";
import {makeReport,drawLedger} from "./verdictArt.ts";
import basket from "./basket.json" with {type:"json"};
import config from "./elysium.json" with {type:"json"};
const base="https://hohocity.xyz",data=process.env.STATE_DIRECTORY;
if(!data)throw Error("Missing card storage");
for(const [file,name] of [["InstrumentSerif-Regular","Instrument Serif"],["InstrumentSerif-Italic","Ledger Italic"],["JetBrainsMono","JetBrains Mono"]]){
 if(!GlobalFonts.registerFromPath("/var/www/northpole/fonts/"+file+".ttf",name))throw Error("Font missing");
}
const art=await loadImage("winter-ledger.jpg"),legs=basket.filter(t=>!t.reward);
let work=0;
const limits=new Map();
setInterval(()=>limits.clear(),60000).unref();
async function rpc(method,params){
 const res=await fetch("https://rpc.montramarkets.xyz",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({jsonrpc:"2.0",id:1,method,params}),signal:AbortSignal.timeout(11000)});
 const {result}=await res.json();
 if(!res.ok||!/^0x[0-9a-f]+$/i.test(result))throw Error("RPC unavailable");
 return BigInt(result);
}
async function publish(req,res){
 const ip=req.headers["x-real-ip"]||"local",n=limits.get(ip)||0;
 if(work>=5||n>=12||limits.size>4000)return res.writeHead(429).end("Busy. Retry in one minute.");
 limits.set(ip,n+1);
 if(![base,"https://www.hohocity.xyz"].includes(req.headers.origin)||!req.headers["content-type"]?.startsWith("application/x-www-form-urlencoded"))return res.writeHead(403).end();
 let raw="";
 for await(const chunk of req){raw+=chunk;if(raw.length>250)return res.writeHead(413).end()}
 const form=new URLSearchParams(raw),wallet=form.get("wallet"),block=form.get("block");
 if(!/^0x[a-f0-9]{40}$/.test(wallet)||!/^\d{1,12}$/.test(block))return res.writeHead(400).end();
 work++;
 try{
  const id=createHash("sha256").update("ledger1/"+wallet+"/"+block).digest("hex").slice(0,32);
  const url=base+"/v/"+id;
  const latest=await rpc("eth_blockNumber",[]),gap=latest-BigInt(block);
  if(gap<0n||gap>3600n)return res.writeHead(409).end("Refresh your verdict and share again.");
  const [sack,...amounts]=await Promise.all([config.sack,...legs.map(t=>t.a)].map(to=>rpc("eth_call",[{to,data:"0x70a08231"+wallet.slice(2).padStart(64,"0")},"0x"+BigInt(block).toString(16)])));
  const r=makeReport(wallet,block,sack,legs.filter((_,i)=>amounts[i]>0n).map(t=>t.s));
  const canvas=createCanvas(1200,630);drawLedger(canvas.getContext("2d"),art,r);
  const disk=await statfs(data);
  if(disk.bavail*disk.bsize<2e9)throw Error("Storage low");
  const tmp=data+"/"+id+"."+process.hrtime.bigint();
  await writeFile(tmp,await canvas.encode("jpeg",94));
  await rename(tmp,data+"/"+id+".jpg");
  const title="Santa put me on the "+(r.nice?"Nice":"Naughty")+" List in Ho Ho City. "+r.held+"/6 basket tokens held. Where do you land?";
  if(form.get("preview")==="1")return res.writeHead(201,{"Content-Type":"application/json"}).end(JSON.stringify({url}));
  res.writeHead(303,{Location:"https://twitter.com/intent/tweet?"+new URLSearchParams({text:title,url}),"Cache-Control":"no-store"}).end();
 }finally{work--}
}
createServer(async(req,res)=>{
 try{
  const path=req.url.split("?")[0];
  if(req.method==="POST"&&path==="/v/publish")return await publish(req,res);
  const m=/^\/v\/([0-9a-f]{32})(\.jpg)?$/.exec(path);
  if(!m||!["HEAD","GET"].includes(req.method))return res.writeHead(404).end();
  const jpg=await readFile(data+"/"+m[1]+".jpg"),url=base+"/v/"+m[1];
  const html=`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Santa’s Verdict · Ho Ho City</title>
<meta property="og:title" content="Santa’s Verdict · Ho Ho City"><meta property="og:type" content="website"><meta property="og:url" content="${url}"><meta property="og:image" content="${url}.jpg">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:type" content="image/jpeg">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="Santa’s Verdict · Ho Ho City"><meta name="twitter:image" content="${url}.jpg"><meta name="twitter:image:alt" content="Santa’s list, SACK balance and basket holdings">
<style>body{margin:0;display:grid;place-items:center;background:#071118;color:#ffd598;min-height:100dvh;font:17px system-ui}main{width:min(96vw,970px);text-align:center}img{width:100%;box-shadow:0 16px 70px #000}a{display:inline-block;padding:13px 18px;margin:24px 6px;color:inherit;text-decoration:none}a:first-of-type{background:#ffd598;color:#08151b;border-radius:6px}</style></head>
<body><main><img src="${url}.jpg" alt="Santa’s verdict at the wallet’s snapshot block"><br><a href="/?verdict">Get my verdict</a><a href="/">Enter Ho Ho City ↗</a></main></body></html>`;
  const content=m[2]?jpg:Buffer.from(html);
  res.writeHead(200,{"Content-Type":m[2]?"image/jpeg":"text/html; charset=utf-8","Content-Length":content.length,"Cache-Control":"public,max-age=31536000,immutable","X-Content-Type-Options":"nosniff"}).end(content);
 }catch(e){console.error(e.code||e.message);res.writeHead(e.code==="ENOENT"?404:503).end("Card unavailable. Refresh your verdict and try again.")}
}).listen(8799,"127.0.0.1");
