// Colour, surface direction and depth of real moments in the town, for the engraved pictures in the launch thread.
// SHOTS='[["name","shot",seconds,[orbit x,y,z offset]]]' BW=2400 BH=1350 TIME=.42 OUT=<folder> PASSES=1 EXCHANGE=1 node scripts/shoot-prints.mjs
// Local production capture. Only simulated prompts are used. No wallet, network feed or user session.
import {chromium} from "playwright-core";
import {createServer} from "vite";
import {spawn} from "node:child_process";
import {once} from "node:events";
import fs from "node:fs";
const dir=process.env.RIDE_QA?"production/qa":process.env.EXCHANGE?"production/trailer/rushes":"production/rushes";fs.mkdirSync(dir,{recursive:true});
const fast=!!process.env.FAST,rate=+(process.env.RATE??24);
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,args:["--use-angle=d3d11","--enable-gpu","--force_high_performance_gpu","--disable-background-timer-throttling"]});
const server=await createServer({server:{host:"127.0.0.1",port:5240,watch:null,hmr:false},logLevel:"error"});
try{
await server.listen();
const page=await browser.newPage({viewport:fast?{width:960,height:450}:{width:+process.env.BW,height:+process.env.BH}});
await page.route('**/*',r=>r.request().url().startsWith('http://127.0.0.1')?r.continue():r.abort());
page.on("pageerror",e=>console.error(e.message));page.on("console",m=>{if(m.text().includes("Shader Error"))console.error(m.text().slice(-780))});
await page.addInitScript(()=>{
 const raf=requestAnimationFrame;window.framesDue=[];window.manual=false;
 window.requestAnimationFrame=cb=>manual?framesDue.push(cb):raf(cb);
});
await page.goto(server.resolvedUrls.local[0]+'?play&time='+(process.env.TIME??'.5')+'&shoot&q=high',{waitUntil:"domcontentloaded"});
await page.waitForFunction(()=>window.__tp&&window.__live.interactables.has("flight")&&!document.querySelector(".loader"),null,{timeout:90000});
await page.waitForTimeout(850);
await page.evaluate(async()=>{
 const {outings:a,startTour,endTour,tours}=await import('/src/game/outings.ts');
 const {input}=await import('/src/game/input.ts');
 const {sled}=await import('/src/game/MiniGames.tsx');
 const {LAYOUT}=await import('/src/game/world.ts');
 const {playScene}=await import('/src/data.ts');
 const {hall}=await import('/src/game/state.ts');
 const {director}=await import('/src/game/director.ts');
 window.manual=true;
 const now=performance.now.bind(performance);
 let lastGift,inter,aim;let t=now(),begin=0,shot="",len=0;
 performance.now=()=>t;
 const v=__live.player.clone(),w=v.clone(),at=(x,y,z)=>v.set(x,y,z);
 function fire(kind){playScene({kind,amt:42000,usd:5200,sym:"MONTRA",t:Date.now(),replay:true})}
 window.setShot=(name,duration)=>{
   shot=name;len=duration;begin=t;
   if(a.id)endTour();
   sled.run=null;__live.rail.riding=false;
   input.f=input.r=0;input.enabled=true;input.throw=input.jump=input.interact=false;
   __cam.yaw=0;__cam.pitch=.08;
   if(name==="inside"||name==="broker"){hall(true);__tp(5,206)}
   else {hall(false);__live.warp=null;__tp(0,14)}
   const ride=key=>startTour(tours.find(r=>r[0]===key));
   if(["steam","windows","rail","locomotive"].includes(name)){ride("loop");a.time=name==="steam"?7:name==="windows"?14:name==="rail"?31:37}
   if(["flight","delivery"].includes(name)){ride("flight");a.time=name==="delivery"?12:4.4}
   if(name==="wheel"){ride("wheel");a.seat=a.wheel.reduce((n,s,i)=>s.p[1]>a.wheel[n].p[1]?i:n,0)}
   if(name==="forge"||name==="flame")fire("buyback");
   if(name==="cart")fire("burn");
   if(name==="toys")fire("mint");
   if(name==="gifts")fire("harvest");
   if(name==="santa")fire("buy");
   if(name==="dawn"){__tp(-.76,-11.34);__cam.yaw=0}
   if(name==="vault")__tp(1,21);
   // The light over the exchange is strongest when the player is far away.
   if(["beam","arrive","roofs2","finale","hill","krampus"].includes(name))__tp(0,45);
   if(name==="finale")window.dispatchEvent(new Event("studioFireworks"));
   const spot=k=>__live.interactables.get(k);
   const enter=k=>{const p=spot(k).pos;__tp(p.x,p.z);spot(k).act()};
   if(["stag","ice","lights","post","bells","cache","lens","arena","sled","tickets"].includes(name))enter(name);
   if(name==="post"){__tp(6,8);input.f=.74;__cam.yaw=Math.PI-.25}
   if(name==="ice"){__tp(22,30);input.f=.64;__cam.yaw=-2.44}
   if(name==="stag"){__cam.yaw=-2.356;input.f=.69}
   if(name==="lights"||name==="arena"){__cam.yaw=Math.PI;__cam.pitch=.05}
   if(name==="cache"){a.points=[[1,14]];__tp(-1.4,12.4);__cam.yaw=-2.18}
   if(name==="bells")a.pattern=[0,1,2,1,0];
   if(name==="strike"){enter("forge");__tp(9.23,-14.68)}
   if(name==="lens"){__tp(.55,-11.67);__cam.yaw=.85;__cam.pitch=-.49}
   if(name.startsWith("hunt")){lastGift=spot("hunt"+(name[4]??0));const p=lastGift.pos;__tp(p.x+.47,p.z+1.66)}
   if(name==="locals"){inter=spot("resident-3");const p=inter.pos;__tp(p.x,p.z+1.44);inter.act()}
   if(name==="handoff"){__tp(0,21);__live.deliveries.push({symbol:"BLOB",hash:"0x"+"9".repeat(64),account:"0x"+"8".repeat(40)})}
   if(name==="carousel"){__tp(30,10);spot("carousel").act()}
   if(name==="bench"){__tp(9.3,-2.4);spot("bench0").act()}
   if(name==="redeem")fire("redeem");
   if(name==="scale")fire("arb");
   if(name==="chase"||name==="krampus")fire("sell");
   if(name==="end")window.dispatchEvent(new Event("studioFireworks"));
 };
 window.roll=()=>{begin=t};
 window.filmCamera=c=>{
   const sec=(t-begin)/1000,f=sec/len,u=.36*f+.64*f*f*(3-2*f);
   const set=(x,y,z,tx,ty,tz,fov=44)=>{
     c.position.set(x,y,z);c.lookAt(tx,ty,tz);c.fov=fov;c.updateProjectionMatrix()
   };
   const orbit=(x,y,z,r,h,angle,fov)=>set(x+Math.sin(angle)*r,y+h,z+Math.cos(angle)*r,x,y,z,fov);
   const rail=(lead,ang,r,h,zoom)=>{
     const b=a.yaw+lead/70;
     orbit(70*Math.sin(b),15.54,70*Math.cos(b),r,h,b+ang,zoom)
   };
   switch(shot){
    case "locals":{const p=inter.pos;orbit(p.x,p.y+1.23,p.z+.62,3.11,.26,1.6-.58*u,37)}break;
    case "cache":orbit(.42,.6,13.51,4.53-u,.7+.39*u,.46+1.3*u,43);if(sec>2)input.interact=true;break;
    case "hunt":case "hunt1":case "hunt2":case "hunt3":case "hunt4":{const p=lastGift.pos;orbit(p.x,p.y+.42,p.z+.23,3.66-1.75*u,1.43-u,-.44-1.51*u,43);if(sec>2.48&&sec<2.52)lastGift.act()}break;
    case "bells":set(-8+u*3,7.6+4*u,-11,-15,10.66,-20,30);break;
    case "strike":set(12-u,1.64,-11.56,8.41,1.3,-16.38,45);if(Math.abs(sec-.9)<.022||Math.abs(sec-1.39)<.023)input.interact=true;break;
    case "lens":set(1.64-3*u,1.83,-10.4,-6.65,6.93,-18.45,41-11*u);if(Math.abs(sec-2.3)<.022)input.interact=true;break;
    case "ice":case "post":case "stag":{
      let p=__live.player;orbit(p.x,p.y+(shot==="stag"?1.29:1.05),p.z,shot==="ice"?4.8:4.56+u,shot==="ice"?2.65:.52+u,shot==="post"?-1.75-1.61*u:shot==="ice"?1.52+.75*u:-.15-1.28*u,44);
      if(shot==="ice")__cam.yaw=-2.44+2.04*u;
    }break;
    case "arena":case "lights":{
       const p=__live.player;
       const dest=__live.targets.get(shot==="arena"?"tgt2":"lantern")?.pos;
       if(dest){__cam.yaw=Math.atan2(p.x-dest.x,p.z-dest.z);__cam.pitch=.057}
       if(Math.abs(sec-.72)<.024||Math.abs(sec-2.22)<.023)input.throw=true;
       set(p.x+2.72-u,p.y+1.4+.75*u,p.z-3,p.x-.34,p.y+1.32,p.z+3,43);
    }break;
    case "sled":{const q=sled.run;if(q){const pos=q.pos,gate=LAYOUT.gates[q.gate];if(gate)input.r=Math.min(1,Math.max(-1,(gate.p[2]-pos.z)*1.2));set(pos.x-2.95,pos.y+3.05+u,pos.z-2.45,pos.x+1.04,pos.y+.2,pos.z,52)}}break;
    case "redeem":orbit(1.1,1.56,11,5.84,1.24,.38-.68*u,44);break;
    case "scale":{const p=LAYOUT.anchors.scale_pivot.p;orbit(p[0],p[1]-.89,p[2],8.71,1,2.06-.35*u,42)}break;
    case "chase":orbit(0,1.6,5.8,12.03-5*u,1.04,.26-.56*u,46);break;
    case "carousel":orbit(34,1.63,10,8.13-u,.77,-1.2+1.21*u,45);break;
    case "steam":rail(7.45,1.28-.8*u,8.4-1.4*u,-.63+.89*u,36);break;
    case "beam":set(-33+19.5*u,25-17.2*u,20-16*u,-6.6,9.4-2.6*u,-18,46);break;
    case "arrive":set(-4.3-1.5*u,1.5+.4*u,-12-1.3*u,-6.45,3.5-.7*u,-18.2,58-6*u);break;
    case "krampus":{const k=[...__live.targets].find(([n])=>n.startsWith("krampus"))?.[1];if(k){const p=k.pos,d=Math.atan2(-p.x,-p.z);orbit(p.x,p.y+.05,p.z,4.7-1.1*u,.55-.2*u,d+1.25-.75*u,42);if([1.5,2.2,2.9].some(h=>Math.abs(sec-h)<.0105))k.hit()}}break;
    case "hill":orbit(46,4,43,31-9*u,12-5*u,-2.75+.7*u,42);break;
    case "roofs2":orbit(-2,8,-4,47-11*u,21-8*u,-2.55+.5*u,43);break;
    case "finale":orbit(-2,13,-4,46+13*u,10+7*u,-.5+.4*u,45);break;
    case "flame":set(7+.6*u,1.1,-14.7-u,7.2,1,-18.4,38);break;
    case "antlers":set(-4.68+.8*u,1.57+.18*u,-11.97,-3.18,1.51,-14.57,38);break;
    case "roofs":orbit(0,7,0,51-13*u,24-10*u,2.84-.51*u,42);break;
    case "dawn":set(-1.28+1.09*u,1.17+1.16*u,-6.93-3.37*u,0,4.4,-21,48);break;
    case "facade":set(-1.2-3.73*u,1.38+1.48*u,-10.75-2.25*u,-6.5,3.55,-18.2,46);break;
    case "inside":set(-1.8+2.31*u,1.84+.63*u,207-4*u,0,2.89,195,47);break;
    case "broker":set(-6.15+2.24*u,1.86+.41*u,199.45,-4.5,1.41,196,34);break;
    case "toys":set(-4.48+.78*u,2.76-.63*u,-32.6+3.7*u,0,1.14,-34+3.62*u,37);break;
    case "cart":set(10+2.51*u,1.1+.63*u,-7.69-3.8*u,7,1,-9.55-6.6*u,45);break;
    case "forge":orbit(7.12,1.25,-16.88,6-1.63*u,1.12-.87*u,.87-.59*u,41);break;
    case "gifts":orbit(0,3.35,4.44,9-1.6*u,-.73+.52*u,-.6+.94*u,46);break;
    case "santa":{const p=director.shot?.target;if(p)orbit(p.x,p.y,p.z,10.22,1.75,2.08-1.16*u,41)}break;
    case "windows":{const b=a.yaw;v.copy(a.ride);set(v.x,16.27,v.z,v.x-20*Math.sin(b+.22-.4*u),11.65,v.z-20*Math.cos(b+.22-.4*u),56)}break;
    case "locomotive":rail(7.45,1.625-.94*u,8.94,2.97-3.16*u,41);break;
    case "rail":rail(3.25,.92-.83*u,19.86+3.34*u,3.72+2.2*u,39);break;
    case "wheel":{let [x,y,z]=a.wheel[a.seat].p;orbit(x,y+.29,z,3.77+6.83*u,.4+2*u,.28+.86*u,43)}break;
    case "flight":case "delivery":{
      const p=a.ride,b=a.yaw;
      if(shot==="delivery"&&Math.abs(a.time-17.45)<.04)a.pressed=true;
      orbit(p.x+1.65*Math.sin(b),p.y+1,p.z+1.65*Math.cos(b),shot==="flight"?9.35:11.78,1.11+u*2.87,b+(shot==="flight"?.64+1.64*u:-1.71-.87*u),38);
    }break;
    case "market":set(-1.95+2.93*u,1.39+.65*u,16.79+12.81*u,0,2.36,38,51);break;
    case "vault":set(2.15-3.52*u,1.83+1.49*u,34.4+5.5*u,0,3.56,45,49);break;
    case "end":orbit(0,14,0,49+10*u,7.15+5*u,-.31+.44*u,44);break;
   }
 };
 window.tick=(ms,read)=>{
   t+=ms;
   const callbacks=framesDue.splice(0);for(const f of callbacks)f(t);
   if(read)return __gl.domElement.toDataURL("image/jpeg",.963).split(",")[1];
 };
});
await page.waitForTimeout(160);
const list=JSON.parse(process.env.SHOTS);
await page.evaluate(()=>{const base=window.filmCamera;window.filmCamera=c=>{window.cam=c;if(!window.eye){base(c);return}const [x,y,z,a,b,d,f,follow]=window.eye;let p={x:0,y:0,z:0};
 if(follow==="krampus")p=[...__live.targets].find(([n])=>n.startsWith("krampus"))?.[1].pos??p;
 if(follow==="ride")p=window.ride();
 c.position.set(p.x+x,p.y+y,p.z+z);c.lookAt(p.x+a,p.y+b,p.z+d);c.fov=f;c.updateProjectionMatrix()}});
await page.evaluate(async()=>{const {outings}=await import('/src/game/outings.ts');window.ride=()=>outings.ride});
for(const [k,shot,sec,eye] of list){
 await page.evaluate(([shot,eye])=>{window.eye=null;setShot(shot,6);window.eye=eye??null},[shot,eye]);
 for(let j=0;j<Math.round(sec*24);j++)await page.evaluate(()=>tick(1000/24,false));
 const raw=await page.evaluate(()=>tick(1000/24,true));fs.writeFileSync(process.env.OUT+"/"+k+"-c.jpg",Buffer.from(raw,"base64"));
 if(process.env.PASSES){
  const out=await page.evaluate(async()=>{
   const T=await import("/node_modules/.vite/deps/three.js").catch(()=>null)??await import("three");const gl=__gl,sc=__scene,c=window.cam,W=gl.domElement.width,H=gl.domElement.height,rt=new T.WebGLRenderTarget(W,H,{samples:4});
   const hide=[];sc.traverse(o=>{if(o.visible&&(o.isPoints||o.isSprite||o.material&&(Array.isArray(o.material)?o.material[0]:o.material).transparent&&!(Array.isArray(o.material)?o.material[0]:o.material).alphaTest||o.renderOrder===1000)){o.visible=false;hide.push(o)}});
   const old=[sc.overrideMaterial,sc.background,sc.fog,gl.toneMapping,gl.outputColorSpace];sc.background=null;sc.fog=null;gl.toneMapping=T.NoToneMapping;
   const shot=(m)=>{sc.overrideMaterial=m;gl.setRenderTarget(rt);gl.setClearColor(0,0);gl.clear();gl.render(sc,c);const d=new Uint8Array(W*H*4);gl.readRenderTargetPixels(rt,0,0,W,H,d);const v=document.createElement("canvas");v.width=W;v.height=H;const x=v.getContext("2d"),im=x.createImageData(W,H);for(let y=0;y<H;y++)im.data.set(d.subarray((H-1-y)*W*4,(H-y)*W*4),y*W*4);x.putImageData(im,0,0);return v.toDataURL("image/png").split(",")[1]};
   const n=shot(new T.MeshNormalMaterial({side:T.DoubleSide})),dm=new T.ShaderMaterial({side:T.DoubleSide,vertexShader:"varying float z;\n#include <common>\n#include <skinning_pars_vertex>\nvoid main(){vec3 transformed=position;\n#include <skinbase_vertex>\n#include <skinning_vertex>\nvec4 p=vec4(transformed,1.);\n#ifdef USE_INSTANCING\np=instanceMatrix*p;\n#endif\nvec4 v=modelViewMatrix*p;z=-v.z;gl_Position=projectionMatrix*v;}",fragmentShader:"varying float z;void main(){float d=clamp(log2(1.+z)/7.,0.,1.);gl_FragColor=vec4(d,fract(d*255.),1.,1.);}"}),d=shot(dm);
   [sc.overrideMaterial,sc.background,sc.fog,gl.toneMapping,gl.outputColorSpace]=old;gl.setRenderTarget(null);for(const o of hide)o.visible=true;return {n,d}});
  fs.writeFileSync(process.env.OUT+"/"+k+"-n.png",Buffer.from(out.n,"base64"));fs.writeFileSync(process.env.OUT+"/"+k+"-d.png",Buffer.from(out.d,"base64"));}
}
}finally{await browser.close();await server.close()}
