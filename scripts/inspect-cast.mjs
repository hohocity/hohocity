// Contact sheet of the shipping GLBs under one camera and light rig.
import {chromium} from 'playwright-core';
import {mkdirSync,writeFileSync} from 'node:fs';
import {createServer} from 'vite';
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,args:['--use-angle=d3d11','--enable-gpu','--force_high_performance_gpu']});
const server=await createServer({server:{host:'127.0.0.1',port:5224,watch:null,hmr:false},logLevel:'error'});
try{
 await server.listen();
 const page=await browser.newPage({viewport:{width:1800,height:880}});
 page.on('pageerror',e=>console.error(e));
 await page.route('**/*',r=>r.request().resourceType()==='document'?r.fulfill({contentType:'text/html',body:'<style>body{margin:0}</style>'}):r.request().url().startsWith(server.resolvedUrls.local[0])?r.continue():r.abort());
 await page.goto(server.resolvedUrls.local[0]+(process.env.ORIGINAL?'?original':''));
 await page.evaluate(async()=>{
  const T=await import('/node_modules/three/build/three.module.js');
  const {GLTFLoader}=await import('/node_modules/three/examples/jsm/loaders/GLTFLoader.js');
  const {MeshoptDecoder}=await import('/node_modules/three/examples/jsm/libs/meshopt_decoder.module.js');
  const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true}); renderer.setSize(1800,880);document.body.appendChild(renderer.domElement);
  const load=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const anim=(await load.loadAsync('/game/anims.glb')).animations.find(a=>a.name==='Idle_Loop');
  anim.tracks=anim.tracks.filter(t=>t.name==='pelvis.position'||t.name.endsWith('.quaternion')&&!/^(index|ring|thumb|middle|pinky|ball_leaf)/.test(t.name));
  const names=location.search.includes('original')?['man2','woman2','santa','kid','elf2','elf']:['man','woman','warden','tailor','man2','guide'];
  const all=await Promise.all(names.map(n=>load.loadAsync('/game/chars/'+n+'.glb')));
  window.avatars=()=>{
    const data={};
    renderer.setScissorTest(false);renderer.setSize(320,342);
    renderer.setViewport(0,0,320,342);
    for(const [i,{scene}] of all.entries()){
      if(!['man','woman','man2','tailor'].includes(names[i]))continue;
      const world=new T.Scene(),key=new T.DirectionalLight(0xffd6ad,2.27);
      const rim=new T.DirectionalLight(0xffd2a0,3.9);
      key.position.set(-4,4,4);rim.position.set(3,3,-4);
      world.add(scene,key,rim,new T.HemisphereLight(0xc2dcff,0x9e8097,1.1));
      world.background=new T.Color(0x192e3e);
      const cam=new T.PerspectiveCamera(15,320/342,.05,30);
      const head=scene.getObjectByName('Head').getWorldPosition(new T.Vector3());
      const y=head.y+(names[i]==='man'?-.048:.012);
      cam.position.set(i%2?-.53:.53,y+.032,1.63);cam.lookAt(head.x,y,head.z);
      renderer.render(world,cam);
      data[names[i]]=renderer.domElement.toDataURL('image/webp',.94).split(',')[1];
    }
    return data;
  };
  window.draw=(close)=>{
    renderer.setScissorTest(true);
    for(const [i,{scene}] of all.entries()){
      const m=new T.AnimationMixer(scene);m.clipAction(anim).play();m.update(.5);
      const world=new T.Scene(),sun=new T.DirectionalLight(0xffebcf,2.3);
      sun.position.set(4,5,6);world.add(scene,sun,new T.HemisphereLight(0xe8f3ff,0xc1a69d,1.95));
      world.background=new T.Color(0x424d58);
      const cam=new T.PerspectiveCamera(close?17:35,300/880,.05,50);
      const head=scene.getObjectByName('Head').getWorldPosition(new T.Vector3());
      const center=close?head.y+.06:.96;
      cam.position.set(close?.235:.49,center,close?1.98:3.28);cam.lookAt(0,center,0);
      renderer.setViewport(i*300,0,300,880);renderer.setScissor(i*300,0,300,880);renderer.render(world,cam);
    }
  };draw(false);
 });
 await page.screenshot({path:process.env.ORIGINAL?'shots/original.jpg':'shots/residents.jpg',quality:95});
 await page.evaluate(()=>draw(true));
 await page.screenshot({path:process.env.ORIGINAL?'shots/original-portraits.jpg':'shots/portraits.jpg',quality:95});
 if(!process.env.ORIGINAL){
   const faces=await page.evaluate(()=>avatars());
   mkdirSync('public/game/portraits',{recursive:true});
   for(const [id,bytes] of Object.entries(faces))writeFileSync('public/game/portraits/'+id+'.webp',Buffer.from(bytes,'base64'));
 }
}finally{await browser.close();await server.close()}
