// Clicks through every buy, sell and creation in the built site against a private copy of the chain. A stand-in wallet
// signs nothing real. Two wallets are played: an ordinary one, and one that can settle several calls at once.
// node scripts/check-trades.mjs <plain|atomic> <tokens|catalog|composites|sack|create|held> [phone]
// The groups do not depend on each other and use separate wallets, so they can run side by side on one copy of the chain.
// First: npx vite build -c scripts/exchange-bench/vite.config.ts, and: node scripts/check-trades.mjs chain (leave it running).
// SITE=dist clicks through the complete built site instead of the exchange alone.
import {chromium} from "playwright-core";
import {spawn} from "node:child_process";
import {readFileSync,existsSync,statSync,mkdirSync} from "node:fs";
import {createServer} from "node:http";
import {extname} from "node:path";
import assert from "node:assert/strict";
import {encodeFunctionData,parseAbi,createPublicClient,http,parseEther,formatEther,erc20Abi,toEventSelector} from "viem";
const groups=["tokens","catalog","composites","sack","create","held"];
const kind=process.argv[2]??"plain",group=process.argv[3]??"tokens",phone=process.argv.includes("phone");assert.ok(groups.includes(group));
const slot=groups.indexOf(group)+(kind==="atomic"?10:0)+(phone?20:0),host="http://127.0.0.1:18699",web=5420+slot,site=process.env.SITE??process.env.BENCH_OUT??"dist-bench";
if(kind==="chain"){
 // State at one fixed block never changes, so keep every answer: a restart does not fetch the chain again.
 const {homedir}=await import("node:os"),{appendFileSync}=await import("node:fs"),live="https://rpc.montramarkets.xyz";
 const ask=body=>fetch(live,{method:"POST",headers:{"content-type":"application/json"},body,signal:AbortSignal.timeout(20000)}).then(r=>r.text());
 const store=process.env.CHAIN_CACHE??homedir()+"/.hoho-chain-cache.jsonl",kept=new Map(),flying=new Map();
 if(existsSync(store))for(const line of readFileSync(store,"utf8").split("\n"))if(line){const [k,v]=JSON.parse(line);kept.set(k,v)}
 const pinned=process.env.FORK_BLOCK??[...kept.keys()].map(k=>k.match(/^block:(\d+)$/)?.[1]).find(Boolean)??String(Number(JSON.parse(await ask('{"jsonrpc":"2.0","id":1,"method":"eth_blockNumber","params":[]}')).result)-3);
 const keep=(k,v)=>{kept.set(k,v);appendFileSync(store,JSON.stringify([k,v])+"\n")};if(!kept.has("block:"+pinned))keep("block:"+pinned,1);
 const answer=async q=>{
  const k=q.method+JSON.stringify(q.params);if(kept.has(k))return {jsonrpc:"2.0",id:q.id,result:kept.get(k)};
  if(!flying.has(k))flying.set(k,(async()=>{for(let i=0;;i++)try{return JSON.parse(await ask(JSON.stringify({...q,id:1})))}catch(e){if(i>3)throw e;await new Promise(r=>setTimeout(r,400*2**i))}})().finally(()=>flying.delete(k)));
  const r=await flying.get(k);if("result" in r&&r.result!==null&&!/blockNumber|gasPrice|fee/i.test(q.method)&&!/"latest"|"pending"/.test(k))keep(k,r.result);return {...r,id:q.id}
 };
 createServer((q,r)=>{let b="";q.on("data",d=>b+=d).on("end",async()=>{try{const m=JSON.parse(b),o=Array.isArray(m)?await Promise.all(m.map(answer)):await answer(m);r.writeHead(200,{"content-type":"application/json"});r.end(JSON.stringify(o))}catch(e){r.writeHead(502);r.end()}})}).listen(18698,"127.0.0.1");
 const child=spawn("production/studio/node_modules/@foundry-rs/anvil-win32-amd64/bin/anvil.exe",["--host","127.0.0.1","--port","18699","--chain-id","99901","--accounts","0","--hardfork","cancun","--auto-impersonate","--gas-price","1000000000","--fork-url","http://127.0.0.1:18698","--fork-block-number",pinned,"--no-storage-caching","--timeout","60000","--silent"],{stdio:"inherit",windowsHide:true});
 child.on("exit",c=>process.exit(c??0));console.log("Chain copy at",pinned,kept.size,"answers kept");await new Promise(()=>{});
}
const vault="0xac1e9046eE3ebb2441b9B97715311F29A27894ba",sack=JSON.parse(readFileSync("src/elysium.json")).sack;
const basket=JSON.parse(readFileSync("src/basket.json"));
const mime={".html":"text/html",".js":"text/javascript",".css":"text/css",".json":"application/json",".webp":"image/webp",".jpg":"image/jpeg",".ttf":"font/ttf",".woff2":"font/woff2",".svg":"image/svg+xml",".wasm":"application/wasm",".mp3":"audio/mpeg"};
const server=createServer((q,r)=>{const u=decodeURIComponent(new URL(q.url,"http://x").pathname);let f=site+u;if(f.endsWith("/"))f+="index.html";if(!existsSync(f))f="public"+u;if(!existsSync(f)||statSync(f).isDirectory()){r.writeHead(404);return r.end()}r.writeHead(200,{"content-type":mime[extname(f)]??"application/octet-stream"});r.end(readFileSync(f))});
await new Promise(ok=>server.listen(web,"127.0.0.1",ok));
const rpc=async(method,params=[])=>{const r=await(await fetch(host,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({jsonrpc:"2.0",id:1,method,params})})).json();if(r.error)throw Object.assign(Error(r.error.message),r.error);return r.result};
const pub=createPublicClient({transport:http(host)});
const me="0x"+[...crypto.getRandomValues(new Uint8Array(20))].map(b=>b.toString(16).padStart(2,"0")).join(""),payer="0x"+(7000+slot).toString(16).padStart(40,"7");
const bal=(t,w=me)=>t?pub.readContract({address:t,abi:erc20Abi,functionName:"balanceOf",args:[w]}):pub.getBalance({address:w});
const sent=[];let code;
// The wallet that settles several calls at once: the account runs them itself in one transaction, or none.
async function together(calls){
 if(!code){
  const {default:solc}=await import("solc");
  const content='pragma solidity 0.8.30; contract F{receive() external payable{} function batch(address[] calldata t,bytes[] calldata a) external{for(uint i;i<t.length;i++){(bool ok,)=t[i].call(a[i]);require(ok);}}}';
  code="0x"+JSON.parse(solc.compile(JSON.stringify({language:"Solidity",sources:{"F.sol":{content}},settings:{evmVersion:"paris",outputSelection:{"*":{"*":["evm.deployedBytecode.object"]}}}}))).contracts["F.sol"].F.evm.deployedBytecode.object;
  await rpc("anvil_setBalance",[payer,"0x8ac7230489e80000"]);
 }
 await rpc("anvil_setCode",[me,code]);
 try{
  const data=encodeFunctionData({abi:parseAbi(["function batch(address[],bytes[])"]),functionName:"batch",args:[calls.map(c=>c.to),calls.map(c=>c.data)]});
  const hash=await rpc("eth_sendTransaction",[{from:payer,to:me,data,gas:"0xb71b00"}]);
  await pub.waitForTransactionReceipt({hash});return hash
 }finally{await rpc("anvil_setCode",[me,"0x"])}
}
const gpu=process.env.GPU?["--use-angle=d3d11","--enable-gpu"]:["--enable-unsafe-swiftshader"];
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,args:gpu});
mkdirSync("production/qa/trades",{recursive:true});
const results=[],began=Date.now(),clock=()=>((Date.now()-began)/1000).toFixed(0)+"s";let page;
try{
 for(let i=0;i<60;i++){try{await rpc("eth_chainId");break}catch{await new Promise(r=>setTimeout(r,500))}}
 await rpc("anvil_setBalance",[me,"0x"+parseEther("60").toString(16)]);
 page=await browser.newPage({viewport:phone?{width:390,height:844}:{width:1440,height:900},hasTouch:phone});page.setDefaultTimeout(60000);
 const errors=[];page.on("pageerror",e=>errors.push(e.message));page.on("console",m=>{if(m.type()==="error"&&!/net::|Failed to load resource|WebGL|GL Driver|CORS/.test(m.text()))errors.push(m.text().slice(0,300))});
 await page.route("https://rpc.montramarkets.xyz/**",async r=>{try{const x=await fetch(host,{method:"POST",headers:{"content-type":"application/json"},body:r.request().postData()});await r.fulfill({status:200,contentType:"application/json",headers:{"access-control-allow-origin":"*"},body:await x.text()})}catch{await r.abort().catch(()=>{})}});
 await page.exposeFunction("walletRpc",async(method,params)=>{
  if(method==="eth_sendTransaction"){const hash=await rpc(method,params);sent.push({n:1,receipt:await pub.waitForTransactionReceipt({hash,pollingInterval:100})});return hash}
  if(method==="wallet_sendCalls"){const id=await together(params[0].calls);sent.push({n:params[0].calls.length,receipt:await pub.getTransactionReceipt({hash:id})});return {id}}
  if(method==="wallet_getCallsStatus"){const r=await rpc("eth_getTransactionReceipt",params);return {status:r?200:100,atomic:true,chainId:"0x1863d",receipts:r?[{transactionHash:r.transactionHash,status:r.status}]:[]}}
  return rpc(method,params)
 });
 await page.addInitScript(([me,atomic])=>{
  let on=false;localStorage.setItem("np.tour","done");
  window.ethereum={request:async({method,params})=>{
   if(method==="eth_accounts")return on?[me]:[];
   if(method==="eth_requestAccounts"){on=true;return [me]}
   if(method==="wallet_switchEthereumChain")return null;
   if(method==="wallet_getCapabilities"){if(!atomic)throw Object.assign(Error("Method not found"),{code:-32601});return {"0x1863d":{atomic:{status:"supported"}}}}
   return window.walletRpc(method,params??[])
  }};
  // The town behind the exchange is not under test, so nothing in it is drawn.
  for(const k of ["drawElements","drawArrays","drawElementsInstanced","drawArraysInstanced","drawRangeElements"])WebGL2RenderingContext.prototype[k]=()=>{};
 },[me,kind==="atomic"]);
 await page.goto("http://127.0.0.1:"+web+"/?time=.81&q=low&market",{waitUntil:"domcontentloaded"});
 await page.locator(".shop").waitFor({timeout:300000}).catch(async()=>{await page.screenshot({path:"production/qa/trades/stuck.jpg"});throw Error("exchange did not open")});
 console.log(clock(),"Exchange open,",kind,"wallet",phone?"phone":"desktop");
 const btn=(name,exact=true)=>page.getByRole("button",{name,exact});
 const tab=n=>page.locator(".main-products button").filter({hasText:n}).click();
 const main=page.locator(".btn-foil.wide");
 const open=async()=>{if(!await page.locator(".shop").count()){await page.waitForTimeout(250);await page.evaluate(()=>window.openMarket?openMarket():dispatchEvent(new KeyboardEvent("keydown",{code:"KeyB",key:"b"})));await page.locator(".shop").waitFor()}};
 // Review, confirm, repeat through any approval, until the order itself settles.
 async function order(what){
  const steps=[],from=sent.length;
  for(let i=0;i<14;i++){
   await page.waitForFunction(()=>{const b=document.querySelector(".btn-foil.wide");return !document.querySelector(".shop")||b&&!b.disabled&&/^Review/.test(b.textContent)},null,{timeout:45000}).catch(async()=>{throw Error(what+": button says "+await main.innerText())});
   await main.click();
   await page.waitForFunction(()=>/Confirm$/.test(document.querySelector(".btn-foil.wide")?.textContent??"")||(!/^(Checking|$)/.test(document.querySelector(".shop-msg")?.textContent??"")&&!document.querySelector(".btn-foil.wide").disabled),null,{timeout:60000});
   const label=await main.innerText();
   if(!/Confirm$/.test(label))throw Error(what+": "+await page.locator(".shop-msg").innerText());
   if(!steps.length&&i===0)await page.screenshot({path:`production/qa/trades/${kind}${phone?"-phone":""}-${what.replace(/\W+/g,"-")}.jpg`,quality:80,type:"jpeg"});
   steps.push(label.replace(" · Confirm",""));const n=sent.length;
   await main.click();
   await page.waitForFunction(()=>!document.querySelector(".shop")||!!document.querySelector(".shop-msg")?.textContent.startsWith("Approved")||[...document.querySelectorAll(".order-slip strong")].some(x=>/^Confirmed/.test(x.textContent))&&!/Checking/.test(document.querySelector(".btn-foil.wide")?.textContent)||/Check the wallet|declined|Error|failed|reverted|Insufficient|unverified|refused|Quote/i.test(document.querySelector(".shop-msg")?.textContent??""),null,{timeout:90000});
   const msg=await page.locator(".shop-msg").innerText({timeout:300}).catch(()=>"");
   if(sent.length===n||sent.at(-1).receipt.status!=="success"||/Check the wallet|unverified|reverted/i.test(msg))throw Error(what+": "+msg);
   if(!msg.startsWith("Approved"))return {steps,wallet:sent.length-from};
   await page.waitForTimeout(500);
  }
  throw Error("approval loop")
 }
 async function test(name,fn,when){if(when!==group)return;
 
  try{await open();const r=await fn();results.push([true,name]);console.log(clock(),"PASS",name,r??"")}
  catch(e){results.push([false,name]);console.log(clock(),"FAIL",name,"·",e.message.replace(/\s+/g," ").slice(0,420));await page.screenshot({path:`production/qa/trades/${kind}-FAIL-${name.replace(/\W+/g,"-")}.jpg`,type:"jpeg"}).catch(()=>{})}
 }
 // Every transaction has a block of its own, so the vault's gain in it is exactly this order's 1%.
 const paid=async(token,fn)=>{
  const r=await fn(),at=sent.at(-1).receipt.blockNumber;
  const read=n=>token?pub.readContract({address:token,abi:erc20Abi,functionName:"balanceOf",args:[vault],blockNumber:n}):pub.getBalance({address:vault,blockNumber:n});
  const cut=await read(at)-await read(at-1n);assert.ok(cut>0n,"no 1% reached the vault");return {...r,cut:formatEther(cut)}
 };
 const amount=v=>page.locator(".shop-amt input").fill(v);
 const pct=p=>page.locator(".shop-chips button").filter({hasText:new RegExp("^"+p+"%$")}).click();
 const side=s=>page.locator(".sides button").filter({hasText:new RegExp("^"+s+"$")}).click();
 const blob=basket.find(l=>l.s==="BLOB").a;

 await tab(/^Token$/);await btn("Connect wallet").click();await page.locator(".sk-caption").waitFor();console.log("PASS connect");
 async function pickSix(s){await tab(/^Token$/);if(phone)await page.locator(".market-nav button").first().click();await btn("SACK six").click();await page.locator(".shop-book ul button").filter({hasText:s}).click()}
 async function find(kindName,q,sym){await tab(/^Token$/);if(phone)await page.locator(".market-nav button").first().click();await btn(kindName).click();await page.getByLabel("Search markets").fill(q);await page.locator(".listing button:not(.star-market)").filter({hasText:sym}).first().click()}

 for(const l of basket.filter(l=>!l.reward)){
  await test("Token buy "+l.s,async()=>{await pickSix(l.s);await side("Buy");await amount("0.05");const b=await bal(l.a);const r=await paid(null,()=>order("buy "+l.s));assert.ok(await bal(l.a)>b);return r},"tokens");
  if(l.s==="BLOB"||l.s==="MONTRA")await test("Token sell "+l.s,async()=>{await pickSix(l.s);await side("Sell");await page.waitForTimeout(1500);await pct(50);const b=await bal(l.a);const r=await paid(l.a,()=>order("sell "+l.s));assert.ok(await bal(l.a)<b);return r},"tokens");
 }
 for(const [a,s] of [["0x6d1523348ad84210ee51d08676618ff5dd2b2819","UNSEEN"],["0xb47c4c8f73f009cc0c0d3f92b388d13e293f0b65","USDC"]]){
  await test("Catalog buy "+s,async()=>{await find("Tokens",a,s);await side("Buy");await amount("0.02");const b=await bal(a);const r=await paid(null,()=>order("buy "+s));assert.ok(await bal(a)>b);return r},"catalog");
  await test("Catalog sell "+s,async()=>{await find("Tokens",a,s);await side("Sell");await page.waitForTimeout(1500);await pct(100);const r=await paid(a,()=>order("sell "+s));assert.equal(await bal(a),0n);return r},"catalog");
 }
 const mega="0xc76051ec06d24f434d8cca2929c90af32fee3a66";
 await test("Composite buy MEGACAP pool",async()=>{await find("Composites","MEGACAP","MEGACAP");await btn("Direct pool").click();await side("Buy");await amount("0.02");const r=await paid(null,()=>order("buy MEGACAP pool"));assert.ok(await bal(mega)>0n);return r},"composites");
 await test("Composite sell MEGACAP pool",async()=>{await find("Composites","MEGACAP","MEGACAP");await btn("Direct pool").click();await side("Sell");await page.waitForTimeout(1500);await pct(50);return paid(mega,()=>order("sell MEGACAP pool"))},"composites");
 await test("Composite buy MEGACAP basket",async()=>{await find("Composites","MEGACAP","MEGACAP");await btn("Via basket").click();await side("Buy");await amount("0.05");return paid(null,()=>order("buy MEGACAP basket"))},"composites");
 await test("Composite sell MEGACAP basket",async()=>{await find("Composites","MEGACAP","MEGACAP");await btn("Via basket").click();await side("Sell");await page.waitForTimeout(1500);await pct(50);return paid(mega,()=>order("sell MEGACAP basket"))},"composites");
 // No pool at all, and several coins inside share one route: the order has to be resized from the zap's own answer.
 await test("Composite buy GLITCH",async()=>{await find("Composites","GLITCH","GLITCH");await side("Buy");await amount("0.05");return paid(null,()=>order("buy GLITCH"))},"composites");
 await test("Composite sell GLITCH",async()=>{await find("Composites","GLITCH","GLITCH");await side("Sell");await page.waitForTimeout(1500);await pct(100);const a=(await page.locator(".contract-id").innerText()).match(/0x[0-9a-f]{40}/i)[0];return paid(a,()=>order("sell GLITCH"))},"composites");
 await test("SACK buy basket",async()=>{await tab(/^SACK$/);await side("Buy");await btn("Via basket").click();await amount("0.5");const r=await paid(null,()=>order("SACK buy basket"));assert.ok(await bal(sack)>0n);return r},"sack");
 await test("SACK buy pool",async()=>{await tab(/^SACK$/);await side("Buy");await btn("Direct pool").click();await amount("0.0005");return paid(null,()=>order("SACK buy pool"))},"sack");
 await test("SACK sell pool",async()=>{await tab(/^SACK$/);await side("Sell");await btn("Direct pool").click();await page.waitForTimeout(1500);await amount("0.0001");return paid(sack,()=>order("SACK sell pool"))},"sack");
 await test("SACK sell basket",async()=>{await tab(/^SACK$/);await side("Sell");await btn("Via basket").click();await page.waitForTimeout(1500);await pct(25);return paid(sack,()=>order("SACK sell basket"))},"sack");
 await test("SACK redeem",async()=>{await tab(/^SACK$/);await side("Redeem");await page.waitForTimeout(1500);await pct(50);return paid(sack,()=>order("SACK redeem"))},"sack");
 await test("SACK mint",async()=>{await tab(/^SACK$/);await side("Mint");await amount("0.001");if(kind==="plain"){await page.getByText("Use Buy to mint with HYPE.").waitFor();return "needs a batching wallet, and says so"}return paid(sack,()=>order("SACK mint"))},"sack");
 await test("SACK collect",async()=>{await tab(/^SACK$/);await side("Collect");return order("SACK collect")},"sack");
 const factory=JSON.parse(readFileSync("src/elysium.json")).compositeFactory;
 const made=async(from,to)=>{const logs=await pub.getLogs({address:factory,fromBlock:from});assert.ok(logs.length,"factory made nothing");return "0x"+logs.at(-1).topics[1].slice(-40)};
 await test("Create template HYPE",async()=>{const b=await pub.getBlockNumber({cacheTime:0});await tab(/Create composite/);await btn("SACK template").click();await page.getByLabel("Ticker suffix").fill("STAR");await amount("0.1");const r=await paid(null,()=>order("create template"));const c=await made(b);assert.equal(await bal(c),parseEther("0.999"));await page.getByText("Open new composite on Montra").waitFor();return {...r,composite:c}},"create");
 await test("Create picked HYPE",async()=>{const b=await pub.getBlockNumber({cacheTime:0});await tab(/Create composite/);await btn("Pick tokens").click();if(await btn("Clear all").count())await btn("Clear all").click();
  for(const q of [blob,"0xb47c4c8f73f009cc0c0d3f92b388d13e293f0b65"]){if(phone)await page.locator(".market-nav button").first().click();await page.getByLabel("Search Montra assets").fill(q);const row=page.locator(".catalog-results button").filter({hasText:q});await row.waitFor();await row.click();await page.locator(".chosen").filter({hasText:q}).waitFor()}
  await page.getByLabel("Ticker suffix").fill("DUO");await amount("0.1");const r=await paid(null,()=>order("create picked"));const c=await made(b);assert.equal(await bal(c),parseEther("0.999"));return {...r,composite:c}},"create");
 await test("Prepare SACK seed",async()=>{await tab(/^SACK$/);await page.getByText("SACK tools",{exact:true}).click();await btn("Prepare SACK").click();return paid(null,()=>order("prepare seed"))},"held");
 await test("Create template held",async()=>{const b=await pub.getBlockNumber({cacheTime:0});await tab(/Create composite/);await btn("SACK template").click();await page.getByLabel("Ticker suffix").fill("HELD");await page.locator(".funding input").check();await amount("0.002");const r=await paid(blob,()=>order("create held"));assert.equal(await bal(await made(b)),parseEther("0.999"));return r},"held");
 await test("Portfolio opens",async()=>{await tab(/^Portfolio$/);await page.getByText("Available HYPE").waitFor({timeout:60000});await btn("Created").click();await btn("History").click();await tab(/^Token$/)},"catalog");
 const mess=await page.evaluate(()=>document.body.innerText.match(/undefined|NaN|\[object/g));assert.equal(mess,null);
 console.log("page errors",errors);assert.deepEqual(errors,[]);
}catch(e){console.log("STOPPED",e.message.slice(0,400));process.exitCode=1}
finally{await browser.close();server.close()}
const bad=results.filter(r=>!r[0]);console.log(results.length-bad.length+"/"+results.length+" passed",bad.map(b=>b[1]));if(bad.length)process.exitCode=1;
