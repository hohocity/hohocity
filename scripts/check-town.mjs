import {chromium} from 'playwright-core';
import {existsSync} from 'node:fs';
const exe = process.env.CHROME_PATH || chromium.executablePath();
const browser = await chromium.launch({executablePath:existsSync(exe)?exe:undefined,args:process.env.GPU ? ['--use-angle=d3d11','--enable-gpu','--force_high_performance_gpu'] : ['--enable-unsafe-swiftshader']});
const server = process.env.TOWN_URL ? null : await (await import('vite')).createServer({server:{host:'127.0.0.1',port:5212,hmr:false,watch:null}});
await server?.listen();
const page=await browser.newPage({viewport:process.env.ULTRA ? {width:1536,height:864} : process.env.MOBILE ? {width:390,height:844} : {width:1280,height:720}, hasTouch:!!process.env.MOBILE});
const errors=[];
page.on('pageerror',e=>{errors.push(e.message);console.log(e.message)});
page.on('console',m=>{if(m.type()==='error'&&!m.text().includes('net::')){errors.push(m.text());console.log(m.text().slice(0,1600))}});
await page.route('**/*',r=>(r.request().url().startsWith('http://127.0.0.1') || (process.env.STATE&&r.request().url().startsWith("https://api.montramarkets.xyz/")) || (process.env.STATE && /^https:\/\/northpole\.16\.178\.251\.145\.sslip\.io\/api\/(np\/state|img\?)/.test(r.request().url()))) ? r.continue():r.abort());
await page.addInitScript(()=>{
  window.played=[];
  const play=AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start=function(...args){window.played.push([this.context.state,this.buffer.duration,this.loop]);return play.apply(this,args)};
});
const snap=async tag=>page.screenshot({path:'shots/'+(process.env.ULTRA?'4k-':process.env.MOBILE?'mobile-':'')+tag+'.jpg',quality:91,timeout:45000});
try{
await page.goto((process.env.TOWN_URL||server.resolvedUrls.local[0].slice(0,-1))+'/?'+(process.argv[2]??'time=0.78'),{waitUntil:'domcontentloaded'});
await page.waitForFunction(()=>window.__live?.targets.size && window.__gl,{},{timeout:90000});
await page.waitForFunction(async()=> (await import('/src/game/state.ts')).hud().ready);
await page.waitForTimeout(1800);
console.log(await page.evaluate(()=>[document.body.innerText.slice(0,140),__gl.info.render, __gl.getContext().getParameter(__gl.getContext().getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)]));
if(await page.locator('.title').count()){
  await page.waitForSelector('.loader',{state:'detached',timeout:60000});
  await snap('check-title');
  await page.locator('.title .btn-line').click();
}
const event=async kind=>page.evaluate(async kind=>(await import('/src/data.ts')).playScene({kind,amt:42,usd:kind==="buy"?420:532,sym:'MONTRA',t:Date.now(),replay:true}),kind);
if (await page.locator('.quest').count()) {
  await page.keyboard.press("m");
  await page.waitForSelector('.minimap.big');await page.waitForTimeout(450);await snap('map-open');
  const tiles=await page.locator(".minimap canvas").evaluate(c=>{
    const px=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
    let n=0;for(let i=0;i<px.length;i+=4)if(px[i]==64&&px[i+1]==83&&px[i+2]==87)n++;
    return n;
  });
  if(tiles<2000)throw Error("Street layer missing: "+tiles);
  await page.keyboard.press("m");
  await page.waitForSelector('.minimap.big',{state:'hidden'});
  await page.waitForTimeout(1200);
  await snap('check-play');
  const size=await page.locator('.stage canvas').evaluate(c=>[c.width,c.height]);
  console.log("Drawing buffer",size);
  if(process.env.ULTRA&&String(size)!=="3840,2160")throw Error('Wrong 4K drawing buffer');
  if(process.env.STALLS){
    await page.keyboard.press("b");
    await page.waitForSelector(".shop");
    await page.waitForTimeout(1250);
    await snap("shop-live");
    await page.keyboard.press("Escape");
    const spot=async (key,label)=>{
      await page.evaluate(k=>{const p=__live.interactables.get(k).pos;__tp(p.x,p.z+1.33);__cam.yaw=0;__cam.pitch=.07;},key);
      await page.waitForFunction(label=>document.querySelector('.prompt')?.innerText.includes(label),label,{timeout:6000});
      await page.keyboard.press("e");
    };
    await spot("tickets","North Pole Express");
    await page.waitForFunction(()=>__live.rail.riding && __live.player.y>7);
    await page.waitForTimeout(1350);
    await snap('observation');
    const rideX=await page.evaluate(()=>__live.rail.x);
    await page.waitForFunction(x=>Math.abs(x-__live.rail.x)>.4,rideX,{timeout:6500});
    await page.keyboard.press("e");
    await page.waitForFunction(()=>!__live.rail.riding && __live.player.y<2);
    console.log("OK rail ride and exit");
    await spot('depot','SACK exchange');
    await page.waitForFunction(()=>__live.player.z>190);
    await page.waitForTimeout(1600);await snap('vault');
    await page.keyboard.down("w");await page.waitForTimeout(700);await page.keyboard.up('w');
    await page.waitForFunction(()=>document.querySelector(".prompt")?.innerText.includes("Pack the six"),null,{timeout:4000});
    await page.keyboard.press("e");
    await page.waitForFunction(()=>__live.press>0);
    for(const s of [-1,1]){
      await spot('desk'+s,s<0?'Trade Santa':'Design a composite');
      await page.waitForSelector('.shop');
      await page.waitForTimeout(600);await snap(s<0?"sack-board":"new-issue");
      await page.keyboard.press('Escape');
    }
    await page.evaluate(()=>__tp(0,207));
    await page.waitForFunction(()=>document.querySelector(".prompt")?.innerText.includes("Return to the square"));
    await page.keyboard.press('e');
    await page.waitForFunction(()=>__live.player.z<0);
    console.log("OK exchange hall, assembly, brokers, return");
    await spot('stoke','Stoke');
    await page.waitForFunction(async()=> (await import('/src/game/Town3.tsx')).fx.fire>8,null,{timeout:4000});
    console.log("OK street exchange and forge");
    for(const [num,[id,spot]] of (await page.evaluate(()=>Array.from(__live.interactables.entries()).filter(([k])=>k.startsWith("stall-")).map(([k,o])=>[k,o.pos.toArray()]))).entries()){
      await page.evaluate(([x,y,z])=>{__tp(x*.69,z);__cam.pitch=.14;__cam.yaw=-Math.sign(x)*Math.PI/2},spot);
      await page.waitForFunction(id=>document.querySelector('.prompt')?.innerText.includes(id.slice(6)),id,{timeout:5000});
      if(num===0){await page.waitForTimeout(700);await snap('stall')}
      await page.keyboard.press('e');
      await page.waitForSelector('.shop');
      if((await page.locator('.sk-detail b').innerText())!==id.slice(6))throw Error(id);
      await page.keyboard.press('Escape');
      console.log('OK',id);
    }
    await page.evaluate(()=>{__tp(8.8,2.3);__cam.yaw=.77});
    await page.evaluate(async()=>{const p=(await import('/src/game/world.ts')).LAYOUT.benches[5].p;__tp(p[0]+.88,p[2]+.88)});
    await page.waitForFunction(()=>document.querySelector('.prompt')?.textContent.includes('Sit'),null,{timeout:5000});
    await page.keyboard.press('e');
    await page.waitForTimeout(800);
    await snap('bench');
    await page.keyboard.press('e');
    await page.waitForFunction(()=>!document.querySelector('.prompt')?.textContent.includes('Stand'));
    console.log('OK bench');
    await page.evaluate(()=>__tp(28.8,10));
    await page.waitForFunction(()=>document.querySelector('.prompt')?.textContent.includes("Ride the carousel"),null,{timeout:5000});
    await page.keyboard.press("e");
    await page.waitForTimeout(1700);
    await snap("carousel");
    await page.waitForFunction(()=>document.querySelector('.prompt')?.innerText.includes("Leave"));
    await page.keyboard.press("e");
    await page.waitForFunction(()=>!document.querySelector('.prompt')?.innerText.includes("Leave"));
    console.log("OK carousel");
    await page.evaluate(()=>{__tp(0,39.9);__cam.yaw=Math.PI;__cam.pitch=.06});
    await page.waitForTimeout(1200);await snap('pavilion');
    await page.evaluate(()=>{__tp(0,24);__cam.yaw=0;__cam.pitch=.14});
    await page.waitForTimeout(700);
  }
  if(process.env.CONTROLS){
    const check=async (label,fn)=>{await page.waitForFunction(fn,null,{timeout:7000});console.log('OK',label)};
    const z0=await page.evaluate(()=>__live.player.z);
    await page.keyboard.down('w');
    await page.waitForFunction(z=>__live.player.z<z-1,z0,{timeout:7000});
    console.log("OK move");
    await page.keyboard.up('w');
    await page.keyboard.press('Space');
    await check("jump",()=>__live.player.y>.55);
    await page.waitForTimeout(850);
    await page.evaluate(()=>{__tp(-31.45,30);__cam.yaw=Math.PI;__cam.pitch=.045});
    await check("arena",()=>document.querySelector('.prompt')?.innerText.includes('target practice'));
    await page.keyboard.press("e");
    await page.waitForTimeout(1100);
    await page.keyboard.press("f");
    await check('snowball strikes target',()=>document.querySelector('.quest')?.innerText.includes('1/5'));
    await snap('check-arena');
    await page.evaluate(()=>__tp(-47.5,0));
    await check('sled start',()=>document.querySelector('.prompt')?.innerText.includes('sled'));
    await page.keyboard.press("e");
    await check('sled moving',()=>__live.player.x>-44);
    await snap('check-sled');
    await page.waitForFunction(()=>__live.player.x>-15,null,{timeout:15000});
    await page.keyboard.press("Escape");
    await page.getByText('Settings',{exact:true}).click();
    await page.getByText('Test voice',{exact:true}).click();
    await page.locator('select').selectOption('low');
    await page.waitForTimeout(700);
    await page.locator('select').selectOption('high');
    await page.keyboard.press('Escape');
    await check('back to town',()=>!document.querySelector('.menu'));
  }
  console.log('Frame samples',await page.evaluate(async()=>{
    const samples=[];
    for(let i=0;i<25;i++)samples.push(await new Promise(requestAnimationFrame));
    return Math.round(24000/(samples.at(-1)-samples[0]))+' fps';
  }));
}else{
  if(await page.locator(".enable-sound").count())await page.locator(".enable-sound").click();
  await snap("rail-watch");
  if(process.env.TOUR){await page.waitForTimeout(7600);await snap('rail-close');}
  await event('buyback');
  await page.waitForTimeout(1500);
  await snap('check-forge');
  await page.waitForTimeout(3700);
  await event('burn');
  await page.waitForTimeout(3300);
  await snap('check-cart');
  if(process.env.SCENES){
    await page.waitForTimeout(3450);
    await event('buy');
    await page.waitForTimeout(3700);
    await snap('check-sleigh');
    await page.waitForTimeout(4800);
    await snap('check-drop');
    await page.waitForFunction(()=>Array.from(__live.interactables.keys()).some(k=>k.startsWith('gift')),null,{timeout:16000});
    console.log('OK gift landed');
  }
}
await event('sell');
if(await page.getByText(/Krampus is coming|dumped|sold /).count()) throw Error('Sell notification still showing');
console.log("Web Audio",await page.evaluate(()=>played.filter(([state,d,loop])=>state==="running"&&!loop)));
if(!await page.evaluate(()=>played.some(([state,d,loop])=>state==="running"&&!loop&&d>2)))throw Error('No spoken audio');

if(errors.length)process.exitCode=1;
}finally{await browser.close(); await server?.close()}
