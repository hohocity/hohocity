import {useEffect,useMemo,useRef} from "react";
import {useFrame} from "@react-three/fiber";
import * as T from "three";
import {Actor,type ActorApi} from "./Actor";
import {live} from "./state";
import {STALLS} from "./world";
import {director} from "./director";
import {openMarket} from "./Shop";
import {sfx} from "./audio";
import basket from "../basket.json";

export const merchants=new Map<number,ActorApi>();
const staff=["tailor","man2","woman","warden","guide","man"] as const;
const tokens=basket.filter(l=>!l.reward).sort((a,b)=>b.w-a.w);
const brass=new T.MeshStandardMaterial({color:0xe1af5c,metalness:.71,roughness:.32});
function Counter({index}:{index:number}){
  const l=tokens[index], stall=STALLS[index];
  const keeper=useRef<ActorApi>(null!), sign=useRef<T.Mesh>(null!);
  const near=useRef(false);
  const map=useMemo(()=>{
    const c=document.createElement("canvas");c.width=1024;c.height=256;
    const ctx=c.getContext("2d")!;
    ctx.fillStyle="#0e2d2b";ctx.fillRect(0,0,1024,256);
    ctx.strokeStyle="#cfb27e";ctx.lineWidth=4;ctx.strokeRect(14,14,996,228);
    ctx.fillStyle="#f5dbac";ctx.font="64px Georgia";ctx.textAlign="center";
    ctx.fillText(l.s.toUpperCase(),512,122);
    ctx.font="34px Georgia";ctx.fillText("S A C K     /     "+l.w+"%",512,190);
    const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=8;
    return tex;
  },[l]);
  useEffect(()=>{
    const key="stall-"+l.s;
    if(keeper.current)merchants.set(index,keeper.current);
    const pos=new T.Vector3(stall.x,.58,stall.z);
    live.interactables.set(key,{pos,r:2.47,label:"Trade "+l.s+" · "+l.w+"% of SACK",act:()=>{
      keeper.current?.play("Yes",.15,true);
      sfx("bell",48);
      openMarket(l.s);
    }});
    live.markers.set(key,{x:pos.x,z:pos.z,kind:"market",label:l.s});
    return ()=>{merchants.delete(index);live.interactables.delete(key);live.markers.delete(key);map.dispose();};
  },[l,map,stall]);
  useFrame(({clock},dt)=>{
    const a=keeper.current;if(!a)return;
    if(live.cinematic)return;
    let target=live.player,nearest=director.on?Infinity:Math.hypot(live.player.x-stall.x,live.player.z-stall.z);
    for(const visitor of live.customers){
      const d=Math.hypot(visitor.x-stall.x,visitor.z-stall.z);
      if(d<nearest){nearest=d;target=visitor;}
    }
    const dx=target.x-stall.x,dz=target.z-stall.z;
    const watching=nearest<3.6;
    if(watching!==near.current){
      a.play(watching?"Idle_Talking_Loop":"Idle_Loop",.32);
      near.current=watching;
    }
    // In stall space +Z points across the lane, toward the customer.
    const yaw=watching?Math.atan2(-Math.sign(stall.yaw)*dz,1.92+dx*Math.sign(stall.yaw)):0;
    a.root.rotation.y=T.MathUtils.damp(a.root.rotation.y,yaw,5,dt);
    const idle=Math.floor((clock.elapsedTime+index*3.2)/6)%3;
    if(!watching)a.play(["Idle_Loop","Idle_FoldArms_Loop","Idle_Loop"][idle],.42);
    sign.current.position.y=.664+Math.sin(clock.elapsedTime*1.35+index)*.006;
    (sign.current.material as T.MeshBasicMaterial).color.setScalar(watching?1.65:.97);
  });
  return <group position={[stall.x,0,stall.z]} rotation-y={stall.yaw}>
    <group position={[-.26,.205,-1.92]}><Actor ref={keeper} name={staff[index]} phase={index*.159} coat={['#606d92','#ae3745','#825537','#43676d','#526394','#547365'][index]}/></group>
    <mesh material={brass} position={[0,.66,-.873]}><boxGeometry args={[1.92,.51,.042]}/></mesh>
    <mesh ref={sign} position={[0,.66,-.849]}><planeGeometry args={[1.9,.477]}/><meshBasicMaterial map={map}/></mesh>
    {[-1,1].map(s=><mesh key={s} material={brass} position={[s*.88,.665,-.839]}><sphereGeometry args={[.018,10,6]}/></mesh>)}
  </group>;
}
export function TradingPost(){return <>{tokens.map((l,index)=><Counter key={l.a} index={index}/>)}</>}
