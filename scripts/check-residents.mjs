// Run against the local development scene, with the chain feed blocked.
import {chromium} from 'playwright-core';
import {createServer} from 'vite';
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
const server=await createServer({server:{host:'127.0.0.1',port:5227,watch:null,hmr:false},logLevel:'error'});
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,args:['--use-angle=d3d11','--enable-gpu','--force_high_performance_gpu']});
try{
 await server.listen();
 const page=await browser.newPage({viewport:{width:1920,height:1080}});
 const url=server.resolvedUrls.local[0];
 await page.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.abort());
 page.on('pageerror',e=>{console.error(e);process.exitCode=1});
 page.on('console',m=>{if(m.type()==='error'&&!m.text().includes('net::')){console.error(m.text().slice(0,1200));process.exitCode=1}});
 await page.goto(url+'?play&time=.804&q=high',{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>window.__tp&&__live.customers.length>=8,null,{timeout:80000});
 await page.waitForSelector('.loader',{state:'detached',timeout:60000});
 const snap=name=>page.screenshot({path:'shots/'+name+'.jpg',quality:95});
 await page.waitForTimeout(650);
 const startCapture=()=>page.evaluate(()=>{
   const stream=document.querySelector('.stage canvas').captureStream(30);
   const r=window.capture=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8',videoBitsPerSecond:18000000});
   window.parts=[];r.ondataavailable=e=>parts.push(e.data);r.start(1000);
 });
 const saveCapture=async name=>{
   const bytes=await page.evaluate(async()=>{
     const done=new Promise(r=>capture.onstop=r);
     capture.stop();await done;capture.stream.getTracks().forEach(t=>t.stop());
     const reader=new FileReader(),value=new Promise(r=>reader.onload=()=>r(reader.result));
     reader.readAsDataURL(new Blob(parts,{type:'video/webm'}));
     return (await value).split(',')[1];
   });
   writeFileSync('shots/'+name+'.webm',Buffer.from(bytes,'base64'));
 };
 const speed=async()=>{
   await page.keyboard.down('w');
   await page.waitForTimeout(350);
   const v=await page.evaluate(async()=>{
     const start=__live.player.clone(),now=performance.now();
     await new Promise(r=>setTimeout(r,630));
     return 1000*start.distanceTo(__live.player)/(performance.now()-now);
   });
   await page.keyboard.up('w');
   return v;
 };
 await page.evaluate(()=>{__tp(0,15);__cam.yaw=Math.PI;__cam.pitch=-.08});
 await page.waitForTimeout(750);
 await page.keyboard.press('c');
 const walk=await speed();
 await page.keyboard.press('c');
 const jog=await speed();
 console.log({walk,jog});
 assert(walk>.85&&walk<1.8&&jog>walk*2.4);
 await page.waitForTimeout(400);
 for(const id of [3,1]){
   await page.evaluate(id=>{
     const p=__live.customers[id];
     if(id===3){__tp(p.x-.92,p.z+.89);__cam.yaw=-.68;}
     else {__tp(p.x+1.17,p.z+.48);__cam.yaw=1.16}
     __cam.pitch=.025;
   },id);
   await page.waitForFunction(id=>document.querySelector('.prompt')?.innerText.includes(__live.interactables.get('resident-'+id).label),id,{timeout:4500});
   if(process.env.RECORD)await startCapture();
   await page.keyboard.press('e');
   await page.waitForSelector('.street-line',{timeout:3000});
   await page.waitForTimeout(1260);
   console.log(await page.locator('.street-line').innerText());
   const test=await page.evaluate(id=>{
      const npc=__scene.getObjectByName('Resident-'+id);
      return {at:npc.position.toArray(),alignment:npc.getWorldDirection(npc.position.clone()).dot(__live.player.clone().sub(npc.position).normalize())};
   },id);
   console.log(test);
   assert(test.alignment>.83);
   await snap('encounter-'+id);
   await page.waitForSelector('.street-line',{state:'hidden',timeout:6000});
   if(process.env.RECORD)await saveCapture('talk-'+id);
   await page.waitForFunction(({id,at})=>__live.customers[id].distanceTo({x:at[0],y:at[1],z:at[2]})>.39,{id,at:test.at},{timeout:12000});
 }
 await page.evaluate(()=>{__tp(1.9,-20.9);__cam.yaw=-1.05;__cam.pitch=.035;__cam.dist=2.37});
 await page.waitForTimeout(800);await snap("station-talk");
 await page.evaluate(()=>{__tp(-.12,13.5);__cam.yaw=Math.PI;__cam.pitch=-.11;__cam.dist=3.9});
 await page.waitForTimeout(850);
 if(process.env.RECORD){
   await startCapture();
   await page.keyboard.press('c');await page.keyboard.down('w');
   await page.waitForTimeout(11200);await page.keyboard.up('w');await page.waitForTimeout(1250);
   await saveCapture('walk');
 }
 console.log("PASS walk/jog, two encounters, eye line, walking resumes");
}finally{await browser.close();await server.close()}

