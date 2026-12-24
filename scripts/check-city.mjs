import {chromium} from "playwright-core";
import {createServer} from "vite";
import assert from "node:assert/strict";
const server=await createServer({server:{host:"127.0.0.1",port:5248,hmr:false,watch:null},logLevel:"error"});
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,args:["--use-angle=d3d11","--enable-gpu","--force_high_performance_gpu"]});
try{
 await server.listen();
 const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:2,hasTouch:true,isMobile:true});
 page.on("pageerror",e=>{console.error(e);process.exitCode=1});
 await page.route("**/*",r=>new URL(r.request().url()).hostname==="127.0.0.1"?r.continue():r.abort());
 const snap=async n=>page.screenshot({path:"production/qa/city-"+n+".jpg",quality:86});
 await page.addInitScript(()=>localStorage.setItem("np.homes.99901",JSON.stringify(["0x"+"1".repeat(64)])));
 await page.goto(server.resolvedUrls.local[0]+"?time=.81",{waitUntil:"domcontentloaded"});
 await page.locator(".title .pick").nth(2).click({timeout:95000});
 await page.getByRole("button",{name:"Play",exact:true}).click({timeout:90000});
 await page.locator(".rotate-screen").waitFor();await snap("rotate");
 assert.equal(await page.locator(".touch").count(),0);
 await page.setViewportSize({width:844,height:390});
 await page.waitForFunction(()=>window.__tp&&document.querySelector(".touch"));
 const wait=ms=>page.waitForTimeout(ms);
 await wait(900);await snap("landscape");
 console.log("landscape",await page.locator(".stage canvas").evaluate(c=>[c.width,c.height]));
 await page.getByLabel("Open the map").click();await wait(300);await snap("map");
 await page.getByText("Route to Aurora Station").click();
 assert.equal(await page.evaluate(()=>window.__live.markers.get("waypoint")?.z),63);
 const warp=async (x,z,yaw=0)=>{await page.evaluate(([x,z,yaw])=>window.__live.warp={x,z,yaw},[x,z,yaw]);await wait(520)};
 await warp(0,59,Math.PI);await snap("station");
 await warp(0,63,Math.PI);
 await page.locator(".prompt").filter({hasText:"Aurora"}).waitFor({timeout:5000});
 await page.keyboard.press("e");await page.waitForFunction(()=>window.__live.rideLook,null,{timeout:5000});
 await wait(660);await snap("coach");await page.keyboard.press("f");await wait(550);await snap("train");
 await page.keyboard.press("e");await page.waitForFunction(()=>!window.__live.rideLook,null,{timeout:5000});
 await warp(3.2,-21);
 await page.locator(".prompt").filter({hasText:"Aurora"}).waitFor({timeout:5000});
 console.log("Both stations, map, boarding and exit passed");
 const tree=await page.evaluate(async()=>{const {TRUNKS}=await import("/src/game/world.ts");return TRUNKS.find(p=>Math.abs(p.x)<45&&p.z < -51&&p.z > -59&&TRUNKS.every(t=>t===p||Math.hypot(t.x-p.x,t.z-p.z-1.4)>2.1))});
 assert.ok(tree);
 for(const [name,x,z,yaw,limit] of [["cottage",18,38,Math.PI,1.95],["tree",tree.x,tree.z+2.1,0,2],["rail pier",70,-3,Math.PI,2.37],["terrace",-5.8,26.75,Math.PI/2,2.38],["ticket desk",3.2,-20.2,0,1.92],["station column",3.8,60.3,Math.PI,1.98]]){
  await warp(x,z,yaw);await page.keyboard.down("w");
  // A round trunk allows sliding around its edge. Test the closest approach over the entire path.
  const closest=await page.evaluate(tree=>new Promise(done=>{
    const start=performance.now();let min=Infinity;
    function sample(){const p=window.__live.player;min=Math.min(min,Math.hypot(p.x-tree.x,p.z-tree.z));
      if(performance.now()-start>1230)done(min);else requestAnimationFrame(sample)}
    sample();
  }),tree);await page.keyboard.up("w");
  const [px,,pz]=await page.evaluate(()=>window.__live.player.toArray());
  const distance=(x-px)*Math.sin(yaw)+(z-pz)*Math.cos(yaw);
  console.log(name,distance.toFixed(3),px.toFixed(2),pz.toFixed(2));
  if(name==="tree"){console.log("closest to trunk",closest);assert.ok(closest>.29*tree.s+.29&&closest<1.13)}else if(!(distance>.25&&distance<=limit))process.exitCode=1;
  await wait(450);
 }
 await warp(0,-10,0);
 await page.keyboard.down("d");await wait(1650);
 const yaw=()=>page.evaluate(()=>window.__live.camYaw);
 const turned=await yaw();assert.ok(turned<-.55&&turned>=-1.58,"Turn toward travel: "+turned);
 await page.evaluate(()=>{for(const [type,x] of [["pointerdown",600],["pointermove",706],["pointerup",706]])document.querySelector(".stage canvas").dispatchEvent(new PointerEvent(type,{bubbles:true,pointerType:"touch",pointerId:9,clientX:x,clientY:100}))});
 await wait(400);
 const drag=await yaw();assert.ok(drag<turned-.45,"Manual override: "+drag);
 await wait(450);assert.ok(Math.abs(await yaw()-drag)<.05);
 await page.keyboard.up("d");console.log("Camera follows without spinning and touch drag overrides it");
}finally{await browser.close();await server.close()}
