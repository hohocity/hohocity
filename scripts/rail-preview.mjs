// Render the actual Watch-mode opening from a local production preview.
// Capture the WebGL canvas only. No wallet, remote feed, microphone or desktop.
import {chromium} from 'playwright-core';
import {writeFileSync} from 'node:fs';
const url=process.env.TOWN_URL||'http://127.0.0.1:5195';
const city=process.argv.includes('--city');
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,args:['--use-angle=d3d11','--enable-gpu','--force_high_performance_gpu']});
try{
 const page=await browser.newPage({viewport:{width:1920,height:1080}});
 page.on('pageerror',e=>{console.error(e);process.exitCode=1});
 await page.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.abort());
 await page.goto(url+'/?play&'+(city?'city':'rail')+'&time=0.81&q=high',{waitUntil:'domcontentloaded'});
 await page.waitForSelector(".quest",{timeout:90000});
 await page.waitForSelector(".loader",{state:"detached",timeout:90000});
 await page.waitForTimeout(2800);
 await page.keyboard.press("v");
 await page.waitForSelector('.scard',{timeout:90000});
 const bytes=await page.evaluate(async city=>{
   const c=document.querySelector('.stage canvas');
   if(!document.querySelector('.scard').textContent.includes(city?'Market Lane':'Express'))throw Error('Opening missing');
   const video=c.captureStream(30);
   const recorder=new MediaRecorder(video,{mimeType:'video/webm;codecs=vp8',videoBitsPerSecond:16000000});
   const parts=[];
   recorder.ondataavailable=e=>parts.push(e.data);
   const stopped=new Promise(resolve=>recorder.onstop=resolve);
   recorder.start(1000);
   await new Promise(resolve=>setTimeout(resolve,city?21600:12700));
   recorder.stop();
   await stopped;
   video.getTracks().forEach(t=>t.stop());
   const blob=new Blob(parts,{type:'video/webm'});
   const result=await new Promise(resolve=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.readAsDataURL(blob)});
   return result.slice(result.indexOf(',')+1);
 },city);
 writeFileSync(city?'shots/old-town.webm':'shots/express.webm', Buffer.from(bytes,'base64'));
 console.log('Saved tour',Math.round(bytes.length*.75/1024),'KiB');
 await page.setViewportSize({width:390,height:844});
 await page.goto(url+(city?'/?watch&city':'/?play')+'&time=0.81&q=high',{waitUntil:'domcontentloaded'});
 await page.waitForSelector(city?'.scard':'.quest',{timeout:45000});
 await page.waitForSelector('.loader',{state:'detached',timeout:60000});
 await page.waitForTimeout(900);
 await page.screenshot({path:city?'shots/city-phone.jpg':'shots/railway-phone.jpg',quality:95});
}finally{await browser.close()}
