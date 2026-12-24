import {chromium} from "playwright-core";
import {preview} from "vite";
const s=process.env.SITE?null:await preview({preview:{host:"127.0.0.1",port:5372}});
const b=await chromium.launch({executablePath:process.env.CHROME_PATH,args:["--use-angle=d3d11","--enable-gpu","--force_high_performance_gpu"]});
try{
const p=await b.newPage({viewport:{width:844,height:390},deviceScaleFactor:2,isMobile:true,hasTouch:true});
if(process.env.PROFILE)await p.addInitScript(()=>{
window.slow={};new PerformanceObserver(l=>{for(const e of l.getEntries())if(e.duration>150)window.slow[e.startTime|0]=e.duration|0}).observe({type:"longtask",buffered:true});
for(const key of ["texImage2D","texSubImage2D","bufferData","compileShader","linkProgram","getProgramParameter","getUniformLocation","getShaderParameter","drawElements","drawArrays","readPixels"]){
 const proto=WebGL2RenderingContext.prototype,fn=proto[key];
 proto[key]=function(...args){const t=performance.now();const result=fn.apply(this,args);const d=performance.now()-t;if(d>20&&key==="texSubImage2D"){const a=args.at(-1);window.slow[(t|0)+"-"+a?.constructor.name+"-"+(a?.src?.slice(-35)||a?.width+"x"+a?.height)]=d|0}if(d>1)window.slow[key]=Math.round((window.slow[key]||0)+d);return result}
}
});
p.on('pageerror',e=>{console.log(e);process.exitCode=1});
for(const phase of ["cold","warm"]){
await p.goto((process.env.SITE||s.resolvedUrls.local[0])+"?play",{waitUntil:"domcontentloaded"});
await p.waitForFunction(()=>window.__live?.interactables.has("loop")&&!document.querySelector(".loader"),null,{timeout:90000});
if(process.env.PROFILE)console.log("Slow",await p.evaluate(()=>window.slow));
console.log(phase,await p.evaluate(()=>[performance.now()|0,...performance.getEntriesByType("resource").filter(x=>x.transferSize>3000000||x.name.includes("rapier")).map(x=>[x.name.split('/').pop().split('?')[0],x.startTime|0,x.responseEnd|0,x.transferSize/1000|0])]));
await p.waitForTimeout(800);
await p.keyboard.down("ArrowRight");await p.waitForTimeout(410);await p.keyboard.up("ArrowRight");
console.log(await p.evaluate(async()=>{
const t=performance.now(),d=[];let prev=t;while(performance.now()-t<3000){await new Promise(requestAnimationFrame);const n=performance.now();d.push(n-prev);prev=n}
return [window.__live.player.toArray(),d.length*1000/(prev-t),d.sort((a,b)=>a-b)[Math.floor(d.length*.95)],window.__gl.domElement.width,window.__gl.info.render.calls]}))
}
}finally{await b.close();await s?.close()}
