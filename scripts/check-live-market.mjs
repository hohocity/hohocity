// Public smoke test. No wallet provider, trades or approvals.
import {chromium} from "playwright-core";
import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
const site="https://hohocity.xyz/";
const files=readdirSync("dist/assets").map(n=>"assets/"+n).concat("lightweight-charts-LICENSE.txt");
for(const path of files){
 const res=await fetch(new URL(path,site),{signal:AbortSignal.timeout(20000)});
 assert.ok(res.ok&&readFileSync("dist/"+path).equals(Buffer.from(await res.arrayBuffer())),path);
}
console.log("Public files match the local build");
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,args:["--use-angle=d3d11","--enable-gpu"]});
try{
 const page=await browser.newPage({viewport:{width:844,height:390},hasTouch:true,isMobile:true});
 page.on("pageerror",e=>{console.error(e);process.exitCode=1});
 await page.goto(site+"?market",{waitUntil:"domcontentloaded",timeout:65000});
 await page.waitForFunction(()=>!document.querySelector(".loader")&&!!document.querySelector(".shop-card"),null,{timeout:150000});
 const btn=name=>page.getByRole("button",{name,exact:true});
 await btn("Trade").click();
 await btn("Direct pool").click();
 await page.locator(".candle[data-ready=true] .chart-tools strong").filter({hasText:"SACK / HYPE"}).waitFor({timeout:25000});
 assert.equal(await page.getByLabel("HYPE amount").inputValue(),"");
 await btn("Via basket").click();
 await btn("Markets").click();
 await btn("Composites").click();
 await page.getByLabel("Search markets").fill("MEGACAP");
 await page.locator(".listing button+button").filter({hasText:"MEGACAP"}).first().click();
 await btn("Chart").click();
 await page.locator(".candle[data-ready=true] .chart-tools strong").filter({hasText:"MEGACAP"}).waitFor({timeout:25000});
 assert.ok(await page.locator(".shop-card").evaluate(c=>c.scrollWidth<=c.clientWidth+2));
 console.log("Live mobile exchange, SACK pool and basket selection, composite search and history passed");
}finally{await browser.close()}
