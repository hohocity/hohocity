import {Children,Suspense,use,useEffect,useLayoutEffect,useRef,useState,type ReactNode} from "react";
import {useFrame,useThree} from "@react-three/fiber";
import {useEnvironment} from "@react-three/drei";
import * as THREE from "three";
import {boot} from "./boot";
import {HDRI,MODELS} from "./bootList";
import {useGLTF} from "./gltf";
import {townModel} from "./townCache";
import {decoded,pending} from "./textureStream";
import {hud,setHud} from "./state";
import {prepareAudio} from "./audio";

// Opening the town without freezing the page. Files are unpacked one by one, the town goes up one part per task,
// shaders compile in parallel, textures upload a few at a time, and the picture only starts once all that is done.
// Every step reports to boot.ts, so the counter shows the real thing.
const breathe=()=>new Promise<void>(r=>setTimeout(r,0));

function Model({path,done}:{path:string;done:()=>void}){useGLTF(path);useEffect(done,[done]);return null}
function TownFile({done}:{done:()=>void}){return <Model path={use(townModel())} done={done}/>}
function Sky({done}:{done:()=>void}){useEnvironment({files:HDRI});useEffect(done,[done]);return null}
/** resolves when every file is unpacked */
export function Unpack({open}:{open:()=>void}){
  const [tick]=useState(()=>{
    const total=MODELS.length+2;let n=0;
    return ()=>{
      n++;boot.step("models",n/(total+1),Math.min(1,(n+1)/(total+1)));
      if(n===total)void decoded().then(()=>{boot.step("models",1);open()});
    };
  });
  return <>
    {MODELS.map(path=><Suspense key={path} fallback={null}><Model path={path} done={tick}/></Suspense>)}
    <Suspense fallback={null}><TownFile done={tick}/></Suspense>
    <Suspense fallback={null}><Sky done={tick}/></Suspense>
  </>;
}

/** Mounts its children one per task. `cost` is each child's share of the work. */
export function Build({children,cost,built}:{children:ReactNode;cost:number[];built:()=>void}){
  // A hidden part still counts, so its place never shifts.
  const parts=Children.toArray(children);
  const [n,set]=useState(0),[whole,finish]=useState(false);
  const last=useRef(built);last.current=built;
  const count=parts.length;
  useEffect(()=>{
    if(whole)return;
    if(n>=count){boot.step("build",1);finish(true);last.current();return}
    const all=cost.slice(0,count).reduce((a,b)=>a+b,0),upto=(k:number)=>cost.slice(0,k).reduce((a,b)=>a+b,0)/all;
    boot.step("build",upto(n)*.99,upto(n+1)*.99);
    const timer=setTimeout(()=>set(k=>k+1),0);
    return ()=>clearTimeout(timer);
  // The parts are fixed once mounting is over.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[n]);
  return <>{whole?parts:parts.slice(0,n)}</>;
}

/** Keep the renderer still until there is something finished to draw. */
export function Hold(){
  const store=useThree(s=>s.get);
  useLayoutEffect(()=>{if(!hud().ready)store().set({frameloop:"never"})},[store]);
  return null;
}

export function Warm({built,direct}:{built:boolean;direct:boolean}){
  const store=useThree(s=>s.get),go=useRef(false),n=useRef(0),stable=useRef(0);
  useEffect(()=>{
    if(!built)return;
    let off=false;
    void (async()=>{
      const {gl,scene,camera}=store();
      boot.step("shaders",0,.1);
      const target=direct?null:new THREE.WebGLRenderTarget(4,4,{type:THREE.HalfFloatType});
      try{
        scene.updateMatrixWorld();
        // One mesh for each shader variant.
        const seen=new Map<string,THREE.Object3D>();
        scene.traverse(o=>{
          const m=o as THREE.Mesh&{isPoints?:boolean;isSprite?:boolean;isInstancedMesh?:boolean;isSkinnedMesh?:boolean;instanceColor?:unknown};
          if(!(m.isMesh||m.isPoints||m.isSprite)||!m.material)return;
          for(const mat of [m.material].flat())seen.set([mat.uuid,m.isInstancedMesh,!!m.instanceColor,m.isSkinnedMesh,m.receiveShadow,Object.keys(m.geometry?.attributes??{}).join()].join(),m);
        });
        const meshes=[...seen.values()],jobs:Promise<unknown>[]=[],size=10;let ready=0,rest=performance.now();
        for(let i=0;i<meshes.length;i+=size){
          if(off||gl.getContext().isContextLost())break;
          // The compiler walks a scene for its lights and an object for its materials. Hand it a few meshes at a
          // time, as an object that holds no lights, so the town is walked once per batch and no light counts twice.
          const some=meshes.slice(i,i+size),batch={traverse:(f:(o:THREE.Object3D)=>void)=>some.forEach(f),traverseVisible(){}} as unknown as THREE.Object3D;
          gl.setRenderTarget(target);
          jobs.push(gl.compileAsync(batch,camera,scene).then(()=>{ready+=some.length;boot.step("shaders",.2+.25*ready/meshes.length,.45)}));
          gl.setRenderTarget(null);
          boot.step("shaders",.2*Math.min(1,(i+size)/meshes.length),.2*Math.min(1,(i+size*2)/meshes.length));
          if(performance.now()-rest>14){await breathe();rest=performance.now()}
        }
        await Promise.race([Promise.all(jobs),new Promise(r=>setTimeout(r,12000))]);
        const textures=pending();
        for(const [i,t] of textures.entries()){
          if(off||gl.getContext().isContextLost())break;
          gl.initTexture(t);
          boot.step("shaders",.45+.54*(i+1)/textures.length,.45+.54*Math.min(1,(i+2)/textures.length));
          if(performance.now()-rest>14){await breathe();rest=performance.now()}
        }
      }catch(e){console.warn("Warm-up skipped",e)}
      target?.dispose();
      if(off)return;
      try{prepareAudio()}catch{/* sound is optional */}
      await breathe();
      boot.step("shaders",1);boot.step("frames",0,.2);
      go.current=true;
      if(!hud().recovering)store().set({frameloop:"always"});
      store().invalidate();
    })();
    return ()=>{off=true};
  },[built,direct,store]);
  // Look along the side streets and the reverse view before the loader fades, so the first turn is smooth too.
  // The active camera controller sets its normal orientation each frame.
  useFrame(({camera},dt)=>{
    if(!go.current||hud().ready)return;
    const frame=n.current++;
    boot.step("frames",Math.min(.95,frame/13),Math.min(.98,(frame+1)/13));
    if(frame<3)camera.rotateY(Math.PI*.5*(frame+1));
    else if(frame===3){
      // Brass, glass and velvet at the back of the market.
      camera.position.set(0,2,27);
      camera.lookAt(0,2,44);
    }else if(frame<9){
      // Both oblique views and the walk back toward the station. Unlike a
      // pivot at spawn these include the reverse arcades up close.
      camera.position.set(0,2.5,24);
      camera.lookAt(0,1,0);
      camera.rotateY(Math.PI*.4*(frame-4));
    }else{
      stable.current=dt<.095?stable.current+1:0;
      if(stable.current>=2||frame>=13){boot.step("frames",1);setHud({ready:true,veil:false});boot.finish()}
    }
  });
  return null;
}
