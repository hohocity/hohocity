import {chromium} from 'playwright-core';
import {createServer} from 'vite';
import assert from 'node:assert/strict';
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,args:['--use-angle=d3d11','--enable-gpu','--force_high_performance_gpu']});
const server=await createServer({server:{host:'127.0.0.1',port:5235,hmr:false,watch:null},logLevel:"error"});
try{
 await server.listen();
 const page=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:1});
 await page.route("**/*",r=>{
   const u=new URL(r.request().url());
   if(u.hostname==="hohocity.xyz"||u.hostname==="127.0.0.1"||u.hostname==="rpc.montramarkets.xyz"&&r.request().method()==="POST"&&!r.request().postData().includes("eth_send")||
     r.request().method()==="GET"&&(u.hostname==="api.montramarkets.xyz"||u.hostname==="hohocity.xyz"&&/^\/api\/(np\/state|img)/.test(u.pathname))||r.request().method()==="OPTIONS")return r.continue();
   return r.abort();
 });
 page.on('requestfailed',r=>{if(r.url().includes('/wallets/'))console.log(r.url().split('/').at(-1),r.failure()?.errorText)});
 page.on('response',r=>{if(r.url().includes('/wallets/'))console.log(r.url().split('/').at(-1),r.status())});
 page.on("pageerror",e=>{console.error(e);process.exitCode=1});
 await page.goto((process.env.SITE||server.resolvedUrls.local[0])+"?play&time=.81",{waitUntil:"domcontentloaded"});
 await page.waitForFunction(()=>window.__live?.interactables.has('loop')&&!document.querySelector(".loader"),null,{timeout:90000});
 await page.keyboard.press("b");
 const btn=text=>page.getByRole("button",{name:text,exact:true});
 const snap=async n=>{await page.waitForTimeout(650);await page.screenshot({path:"production/qa/hall-"+n+".png"})};
 await page.waitForSelector(".candle[data-ready=true] canvas",{timeout:26000});await snap("sack");

 for(const [w,h] of [[1280,720],[390,844],[844,390]]){
  await page.setViewportSize({width:w,height:h});await snap(String(w));
  assert.ok(await page.locator(".shop-card").evaluate(n=>n.scrollWidth<=n.clientWidth+1))
 }
 await page.setViewportSize({width:1440,height:900});
 await btn("Portfolio").click();await snap("portfolio");
 const creator=(await (await fetch("https://api.montramarkets.xyz/api/composites/0x9671f16fdd4032480d3a5aeb3669aa9fa34707ee")).json()).creator;
 await page.getByLabel("Public wallet").fill(creator);await btn("View portfolio").click();
 await page.locator(".folio-row").first().waitFor({timeout:52000}).catch(async e=>{console.log(await page.locator(".holdings [role=status],.holdings [role=alert]").allInnerTexts());throw e});
 await btn("History").click();await page.locator(".folio-row").first().waitFor({timeout:40000});
 await btn("Created").click();await page.locator(".folio-row").filter({hasText:"SACK"}).first().getByRole("button",{name:/Trade/}).click();
 await page.getByText(/SACK weights/).waitFor();
 assert.match(await page.locator(".market-legs").innerText(),/BLOB \d+\.\d+%/);
 console.log("PASS wallet lookup, swaps, created SACK, market navigation and Montra weights");
 await btn("Create composite").click();await snap('create');
}finally{await browser.close();await server.close()}