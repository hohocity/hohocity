// Films the real exchange: a real mouse and keyboard on the real interface, trading on the private chain copy.
// Every distinct look (hover, press, each typed letter, quote, receipt) is kept at double size with its cursor position
// and timing. node scripts/record-exchange.mjs <buy|sack|create> <out folder>   (needs check-trades.mjs chain and BENCH_OUT)
import {chromium} from "playwright-core";
import {createHash} from "node:crypto";
import {createServer} from "node:http";
import {readFileSync,existsSync,statSync,mkdirSync,writeFileSync} from "node:fs";
import {extname} from "node:path";
import {parseEther} from "viem";
const take=process.argv[2],out=process.argv[3]+"/"+take,host="http://127.0.0.1:18699",site=process.env.BENCH_OUT,port={buy:5461,sack:5462,create:5463}[take];
mkdirSync(out,{recursive:true});
const mime={".html":"text/html",".js":"text/javascript",".css":"text/css",".json":"application/json",".webp":"image/webp",".jpg":"image/jpeg",".ttf":"font/ttf",".woff2":"font/woff2",".svg":"image/svg+xml"};
const server=createServer((q,r)=>{const u=decodeURIComponent(new URL(q.url,"http://x").pathname);let f=site+u;if(f.endsWith("/"))f+="index.html";if(!existsSync(f))f="public"+u;if(!existsSync(f)||statSync(f).isDirectory()){r.writeHead(404);return r.end()}r.writeHead(200,{"content-type":mime[extname(f)]??"application/octet-stream"});r.end(readFileSync(f))});
await new Promise(ok=>server.listen(port,"127.0.0.1",ok));
const rpc=async(method,params=[])=>{const r=await(await fetch(host,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({jsonrpc:"2.0",id:1,method,params})})).json();if(r.error)throw Object.assign(Error(r.error.message),r.error);return r.result};
const me="0x"+createHash("sha256").update(take+Date.now()).digest("hex").slice(0,40);
await rpc("anvil_setBalance",[me,"0x"+parseEther("24.6").toString(16)]);
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,args:["--enable-unsafe-swiftshader"]});
const page=await(await browser.newContext({viewport:{width:1600,height:900},deviceScaleFactor:2})).newPage();page.setDefaultTimeout(30000);
await page.route("https://rpc.montramarkets.xyz/**",async r=>{try{const x=await fetch(host,{method:"POST",headers:{"content-type":"application/json"},body:r.request().postData()});await r.fulfill({status:200,contentType:"application/json",headers:{"access-control-allow-origin":"*"},body:await x.text()})}catch{await r.abort().catch(()=>{})}});
await page.exposeFunction("walletRpc",(m,p)=>rpc(m,p));
await page.addInitScript(([me,on])=>{window.ethereum={request:async({method,params})=>method==="eth_accounts"?(on?[me]:[]):method==="eth_requestAccounts"?(on=true,[me]):method==="wallet_switchEthereumChain"?null:method==="wallet_getCapabilities"?{}:window.walletRpc(method,params??[])}},[me,take!=="buy"]);
await page.goto("http://127.0.0.1:"+port+"/",{waitUntil:"domcontentloaded"});
await page.addStyleTag({content:"html,body,#root,.shop{background:transparent!important}.shop{backdrop-filter:none!important}.shop:before,.shop:after{display:none!important}*{caret-color:transparent!important;scrollbar-width:none!important}"});
await page.locator(".shop").waitFor();
const log=[],began=Date.now();let mouse={x:1500,y:840},last="",n=0;
async function snap(kind,extra={}){
 const card=await page.locator(".shop-card").boundingBox({timeout:400}).catch(()=>null);if(!card)return;
 const png=await page.screenshot({omitBackground:true,type:"png"}).catch(()=>null);if(!png)return;
 const hash=createHash("md5").update(png).digest("hex"),same=hash===last;
 if(!same){n++;writeFileSync(`${out}/${String(n).padStart(3,"0")}.png`,png);last=hash}
 log.push({frame:n,kind,card,mouse:{...mouse},t:Date.now()-began,...extra});return same
}
const box=async l=>{await l.waitFor();const b=await l.boundingBox();return {x:b.x+b.width/2,y:b.y+b.height/2,w:b.width,h:b.height}};
async function press(l,name,{wait=350,at}={}){
 await l.scrollIntoViewIfNeeded();const b=await box(l);if(at)b.x+=b.w*at;mouse={x:Math.round(b.x),y:Math.round(b.y)};
 await page.mouse.move(mouse.x,mouse.y,{steps:4});await page.waitForTimeout(260);await snap("hover",{name,box:b});
 await page.mouse.down();await page.waitForTimeout(110);await snap("down",{name});await page.mouse.up();await page.waitForTimeout(wait);await snap("up",{name})
}
async function type(l,text,name){for(const c of text){await page.keyboard.type(c);await page.waitForTimeout(40);await snap("key",{name,c})}}
const until=async(fn,name,ms=30000)=>{const t0=Date.now();while(Date.now()-t0<ms){const ok=await fn();await snap(ok?"ready":"wait",{name});if(ok)return;await page.waitForTimeout(240)}throw Error("never: "+name)};
const tab=t=>page.locator(".main-products button").filter({hasText:t}),main=page.locator(".btn-foil.wide"),said=async r=>r.test(await main.innerText().catch(()=>""));
const drawn=()=>page.locator(".candle[data-ready=true] canvas").count();
const confirm=async(label)=>{
 await press(main,"review",{wait:60});await until(()=>said(/Confirm$/),"quote");await page.waitForTimeout(500);await snap("hold",{name:"slip"});
 await main.scrollIntoViewIfNeeded();
 if(process.env.MACRO){
  const b=await box(main),cdp=await page.context().newCDPSession(page),clip={x:b.x-300,y:b.y-150,width:600,height:Math.min(300,900-b.y+150),scale:1};
  await cdp.send("Emulation.setDeviceMetricsOverride",{width:1600,height:900,deviceScaleFactor:6,mobile:false});
  const shot=async n=>writeFileSync(out+"/macro-"+n+".png",Buffer.from((await cdp.send("Page.captureScreenshot",{format:"png",clip})).data,"base64"));
  await page.waitForTimeout(400);await shot("rest");await page.mouse.move(b.x,b.y);await page.waitForTimeout(300);await shot("hover");await page.mouse.down();await page.waitForTimeout(150);await shot("down");
  writeFileSync(out+"/macro.json",JSON.stringify({clip,box:b}));await browser.close();server.close();process.exit()
 }
 await press(main,"confirm",{wait:30});
};
await until(drawn,"open",20000);await page.waitForTimeout(900);await snap("hold",{name:"open"});
if(take==="buy"){
 await press(tab(/^Token$/),"token tab");await until(async()=>await page.locator(".listing").count()>8&&await drawn(),"markets");await page.waitForTimeout(700);await snap("hold",{name:"markets"});
 const find=page.getByLabel("Search markets");await press(find,"search");await type(find,"MONTRA","search");
 const row=page.locator(".listing button:not(.star-market)").filter({hasText:/^MO?MONTRA|MONTRA/}).filter({hasText:"0x063f"});await until(()=>row.count(),"found");
 await press(row.first(),"pick");await until(async()=>/MONTRA/.test(await page.locator(".sk-detail b").innerText())&&await drawn(),"chart");await page.waitForTimeout(900);await snap("hold",{name:"chart"});
 await press(main,"connect",{wait:900});await page.waitForTimeout(900);await snap("hold",{name:"wallet"});
 await press(page.locator(".shop-buy .shop-chips button").filter({hasText:/^0\.5$/}),"amount");
 await confirm();for(let i=0;i<14&&await page.locator(".shop").count();i++){await snap("wait",{name:"sending"});await page.waitForTimeout(220)}
}
if(take==="sack"){
 await press(page.locator(".shop-buy .shop-chips button").filter({hasText:/^1$/}),"amount");
 await confirm();for(let i=0;i<14&&await page.locator(".shop").count();i++){await snap("wait",{name:"sending"});await page.waitForTimeout(220)}
}
if(take==="create"){
 await press(tab(/Create composite/),"create tab",{wait:500});await until(async()=>await page.locator(".catalog-results button").count()>6,"assets");await page.waitForTimeout(700);await snap("hold",{name:"assets"});
 for(const [i,s] of ["MONTRA","BLOB","LEASH"].entries()){
  const a=JSON.parse(readFileSync("src/basket.json")).find(l=>l.s===s).a,field=page.getByLabel("Search Montra assets"),row=page.locator(".catalog-results button").filter({hasText:a});
  await press(field,"find "+s,{wait:120});await type(field,s,"find "+s);await until(()=>row.count(),"found "+s);
  await press(row.first(),"add "+s,{wait:200,at:.4});await until(()=>page.locator(".chosen").filter({hasText:a}).count(),"added "+s);await page.waitForTimeout(350);await snap("hold",{name:"added "+s})
 }
 const code=page.getByLabel("Ticker suffix");await press(code,"ticker",{wait:120});await type(code,"STAR","ticker");
 for(const [s,w] of [["MONTRA","50"],["BLOB","30"],["LEASH","20"]]){const f=page.getByLabel(s+" percent");await press(f,"weight "+s,{wait:80});await page.keyboard.press("Control+A");await page.keyboard.press("Backspace");await type(f,w,"weight "+s)}
 await press(page.locator(".shop-buy .shop-chips button").filter({hasText:/^0\.5$/}),"amount");
 await confirm();await until(()=>page.getByText("Open new composite on Montra").count(),"live",40000);await page.waitForTimeout(600);
 await page.getByText("Open new composite on Montra").scrollIntoViewIfNeeded();await page.waitForTimeout(200);await snap("hold",{name:"done"})
}
writeFileSync(out+"/log.json",JSON.stringify(log,null,1));console.log(take,n,"frames",log.length,"moments",((Date.now()-began)/1000).toFixed(0)+"s");
await browser.close();server.close();
