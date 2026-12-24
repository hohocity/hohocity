import {useEffect} from "react";
import {useThree} from "@react-three/fiber";
import * as THREE from "three";
import {useHud,setHud} from "./state";
import {resetInput} from "./input";
import {revive} from "./textureStream";

// Phones take the GPU context away from a page in the background, and any browser may after sleep or a driver reset.
// That is routine. Hold the last state behind the winter panorama, bring the images back and carry on from the same
// spot. If the browser never returns the context, start a new renderer in the same session.
const PATIENCE=2800;
export function ContextGuard({restart}:{restart:()=>void}){
  const gl=useThree(s=>s.gl);
  useEffect(()=>{
    const canvas=gl.domElement,ctx=gl.getContext();
    let ended=false,waiting:Promise<void>|null=null,visible=0;
    const lost=(e?:Event)=>{
      e?.preventDefault();
      if(waiting)return;
      visible=0;resetInput();
      setHud({recovering:true,veil:true});
      waiting=revive();
    };
    const restored=async()=>{
      if(!waiting)lost();
      await waiting;
      waiting=null;
      if(ended||ctx.isContextLost())return;
      resetInput();
      setHud({recovering:false});
      // Shaders compile again on these frames. Keep the panorama until the town is drawn.
      for(let i=0;i<5;i++)await new Promise(requestAnimationFrame);
      if(!ended&&!waiting)setHud({veil:false});
    };
    // Safari can drop a context without sending the event until the page is touched again.
    const check=()=>{
      if(document.hidden||!ctx.isContextLost()){visible=0;return}
      if(!waiting)lost();
      if((visible+=400)<PATIENCE)return;
      ended=true;clearInterval(timer);restart();
    };
    const timer=setInterval(check,400);
    canvas.addEventListener("webglcontextlost",lost);
    canvas.addEventListener("webglcontextrestored",restored);
    return ()=>{
      ended=true;clearInterval(timer);
      canvas.removeEventListener("webglcontextlost",lost);
      canvas.removeEventListener("webglcontextrestored",restored);
    };
  },[gl,restart]);
  return null;
}

/** ask for the fast GPU first, then take whatever the device will give */
export function createRenderer(props:object){
  let failure:unknown;
  for(const powerPreference of ["high-performance","default","low-power"] as const){
    try{return new THREE.WebGLRenderer({...props,antialias:false,stencil:false,powerPreference})}
    catch(e){failure=e}
  }
  throw failure;
}

export function Veil(){
  const on=useHud(s=>s.veil);
  return <div className={"veil"+(on?" on":"")} aria-hidden={!on} role="status">{on&&<span>Lighting the lamps</span>}</div>;
}
