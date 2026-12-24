import {preview} from "vite";
import {chromium} from "playwright-core";
import assert from "node:assert/strict";
const server=await preview({preview:{host:"127.0.0.1",port:5368}});
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,args:["--use-angle=d3d11","--enable-gpu"]});
try{
 const page=await browser.newPage();
 page.on("pageerror",e=>{console.error(e);process.exitCode=1});
 for(const phase of ["cold","warm"]){
   await page.goto(server.resolvedUrls.local[0]+"?play",{waitUntil:"domcontentloaded"});
   await page.waitForFunction(()=>window.__live?.interactables.has("loop")&&!document.querySelector(".loader"),null,{timeout:48000});
   const stats=await page.evaluate(async()=>[Math.round(performance.now()),performance.getEntriesByType("resource").filter(x=>x.name.includes("/town.glb")).length,(await(await caches.open("hohocity-town")).keys()).length]);
   console.log(phase,stats);
   assert.equal(stats[1],phase==="cold"?1:0);
   assert.equal(stats[2],1);
 }
}finally{await browser.close();await server.close()}
