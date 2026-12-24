import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const url=process.env.TOWN_URL||'https://hohocity.xyz/';
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,args:['--use-angle=d3d11','--enable-gpu','--force_high_performance_gpu']});
try{
 const page=await browser.newPage({viewport:{width:1536,height:864}});
 const errors=[];
 page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
 page.on('response',r=>{if(r.url().startsWith(url)&&r.status()>=400)errors.push([r.status(),r.url()])});
 for(const phase of ["cold","warm"]){
  await page.goto(url,{waitUntil:'domcontentloaded',timeout:60000});
  await page.waitForSelector(".title .btn-foil",{timeout:150000});
  console.log("Chooser ms",await page.evaluate(()=>performance.now()|0));
  await page.locator(".loader").waitFor({state:"detached",timeout:150000});
  console.log(phase,await page.evaluate(()=>{
    const a=performance.getEntriesByType("resource").filter(x=>x.name.includes("/game/"));
    return {ms:Math.round(performance.now()),MB:(a.reduce((n,x)=>n+x.transferSize,0)/1e6).toFixed(2),count:a.length,cached:a.filter(x=>!x.transferSize).length,town:a.filter(x=>x.name.includes("town.glb")).map(x=>x.transferSize)}
  }));
 }
 await page.locator('.title .btn-foil').click({timeout:150000});
 await page.locator('.status.live').waitFor({timeout:38000});
 await page.waitForFunction(()=>window.__live.interactables.has('loop'));
 await page.screenshot({path:"shots/vps-square.jpg",quality:93});
 await page.keyboard.press("b");
 await page.getByText(/#44 ·/).waitFor({timeout:18000});
 await page.getByRole('button',{name:'Create composite',exact:true}).click();
 await page.locator(".catalog-results button").first().waitFor();
 await page.waitForFunction(()=>Array.from(document.querySelectorAll(".catalog-results img")).some(i=>i.naturalWidth>0));
 console.log("Trending rows and cap",await page.locator(".catalog-results button").count(),await page.locator(".asset-cap").first().innerText());
 await page.getByRole('button',{name:'Pick tokens',exact:true}).click();
 await page.getByLabel('Search Montra assets').fill("YTR");
 await page.locator('.catalog-results button').filter({hasText:"0x5ebd8efb0ff0387702365ec0baccda20621f54eb"}).waitFor({timeout:15000});
 console.log("VPS loads, live status, Aurora Line, SACK #44, live Montra search OK");
 assert.deepEqual(errors,[]);
}finally{await browser.close()}
