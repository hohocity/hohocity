import {chromium} from 'playwright-core';
import {createServer} from 'vite';
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,args:['--use-angle=d3d11','--enable-gpu','--force_high_performance_gpu']});
const server=await createServer({server:{host:'127.0.0.1',port:5221,watch:null,hmr:false},logLevel:'error'});
try{
 await server.listen();
 const page=await browser.newPage({viewport:{width:1920,height:1080}});
 await page.route('**/*',r=>r.request().url().startsWith('http://127.0.0.1')?r.continue():r.abort());
 page.on("console",m=>{if(m.type()==="error"&&!m.text().includes("net::")){console.error(m.text().slice(0,1600));process.exitCode=1}});
 page.on("pageerror",e=>{console.error(e);process.exitCode=1});
 const tag=process.argv[2]||'town';
 await page.goto(server.resolvedUrls.local[0]+'?play&time='+(process.env.TIME||'.81')+'&q='+(process.env.Q||'high'),{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>window.__tp && window.__gl&&window.__live?.targets.size,null,{timeout:80000});
 await page.waitForSelector('.loader',{state:'detached',timeout:60000});
 await page.waitForTimeout(650);
 const snap=async n=>page.screenshot({path:'shots/'+tag+'-'+n+'.jpg',quality:93});
 await snap('spawn');

 const visit=async ([x,z,a,p])=>{await page.evaluate(([x,z,a,p])=>{__tp(x,z);__cam.yaw=a;__cam.pitch=p},[x,z,a,p]);await page.waitForTimeout(810)};
 const profile=async (name,pan=false)=>{
 console.log(name,await page.evaluate(async pan=>{
 const gl=__gl,info=gl.info; info.autoReset=false;
 const frames=[], calls=[],tris=[];
 const tick=()=>new Promise(r=>requestAnimationFrame(r));
 let t=await tick();const start=t;info.reset();
 while(t-start<(pan?6000:3500)){
   if(pan)__cam.yaw=2*Math.PI*(t-start)/6000;
   const next=await tick();frames.push(next-t);calls.push(info.render.calls);tris.push(info.render.triangles);info.reset();t=next}
 const stat=(a,p=.5)=>Math.round(a.sort((a,b)=>a-b)[Math.floor(a.length*p)]*10)/10;
 info.autoReset=true;
 const spikes=frames.flatMap((v,i)=>v>40?[Math.round(frames.slice(0,i).reduce((a,b)=>a+b,0))+"ms +"+Math.round(v)]:[]);
 const count={};__scene.traverseVisible(o=>{if(!o.isMesh)return;const n=o.isSkinnedMesh?'skinned':o.material.name||o.material.type;count[n]=(count[n]||0)+(o.count??1)*(o.geometry.index?.count??o.geometry.attributes.position?.count??0)/3});
 return {gpu:gl.getContext().getExtension("WEBGL_debug_renderer_info")?gl.getContext().getParameter(0x9246).split(" Direct3D")[0]:"unknown",fps:Math.round(frames.length*1000/(t-start)),median:stat(frames),p95:stat(frames,.95),spikes,calls:stat(calls),triangles:stat(tris),w:gl.domElement.width,largest:Object.entries(count).sort((a,b)=>b[1]-a[1]).slice(0,7)};
 },pan));};
 if(!process.env.VIEWS){await visit([0,24,0,.14]);await profile('market');await visit([6,-7,-.33,.01]);await profile('north');await visit([-.76,-11.34,-.064,-.148]);await profile("entry");}
 if(process.env.CITY){
   for (const [name,view] of [["hall",[0,15,Math.PI,-.23]],["arcade",[28,1,.39,-.14]],["arena",[-32,26,Math.PI,-.17]]]){
     await visit(view);await snap(name);await profile(name);
   }
 }
 if(process.env.PAN){
   await visit([0,24,0,.14]);await snap('market');await page.waitForTimeout(1300);await profile("turn360",true); await profile("secondTurn",true);
 }
 if(process.env.VAULT){
   await page.evaluate(()=>__live.interactables.get("depot").act());
   await page.waitForFunction(()=>__live.player.z>190);
   await page.waitForTimeout(900);await snap("hall");await page.waitForTimeout(1200);await profile("vault");
   await page.evaluate(()=>__live.interactables.get("hall-exit").act());
   await page.waitForFunction(()=>__live.player.z<0);
 }
 const views=JSON.parse(process.env.VIEWS||'[[0,-14,0,-0.12],[0,-19,0,-0.16],[5.8,-12,-0.22,0.05]]');
 for(const [i,v] of views.entries()){await visit(v);await snap(i)}
}finally{await browser.close();await server.close()}
