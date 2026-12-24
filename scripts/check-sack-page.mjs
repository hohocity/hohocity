import {chromium} from 'playwright-core';
import {preview} from 'vite';
import assert from 'node:assert/strict';
const s=process.env.SITE?null:await preview({preview:{host:"127.0.0.1",port:5392}});
const b=await chromium.launch({executablePath:process.env.CHROME_PATH,args:['--use-angle=d3d11','--enable-gpu']});
try{
 const p=await b.newPage({viewport:{width:1440,height:1050}});
 const errors=[];p.on("pageerror",e=>errors.push(e.message));
 if(s)await p.route('**/official-sack.json',r=>r.fulfill({json:{creator:"0x48452e9289b9d8dcc3ab7b60bfa4306546aa9325",status:"waiting",asOf:Date.now()}}));
 await p.goto((process.env.SITE??s.resolvedUrls.local[0])+'?sack',{waitUntil:"domcontentloaded"});
 await p.locator('.token-lockup').waitFor();
 await p.waitForTimeout(1600);
 console.log(await p.locator('.token-lockup').innerText());
 for(const w of [1440,390]){
  await p.setViewportSize({width:w,height:1050});
  await p.waitForTimeout(500);await p.screenshot({path:'production/qa/dashboard-'+w+'.png'});
  assert.ok(await p.locator('.sack-page').evaluate(n=>n.scrollWidth<=n.clientWidth+1));
 }
 assert.ok(await p.locator("canvas").evaluate(el=>el.getContext("2d").getImageData(0,0,el.width,el.height).data.some(x=>x)));
 assert.deepEqual(errors,[])
}finally{await b.close();await s?.close()}
