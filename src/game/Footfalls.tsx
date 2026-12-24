import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, type RefObject } from "react";
import * as T from "three";
import { live } from "./state";
import { height, onStreet, LAKE } from "./world";
import { sled } from "./MiniGames";
import type { ActorApi } from "./Actor";
import { footstep } from "./audio";

// A circular buffer keeps the cost of tracks independent of distance walked.
export function Footfalls({grounded,actor}:{grounded:RefObject<boolean>;actor:RefObject<ActorApi|null>}) {
  const spray=useRef<T.InstancedMesh>(null!);
  const sole=useMemo(()=>{
    const c=document.createElement("canvas");c.width=96;c.height=192;
    const g=c.getContext("2d")!;
    g.fillStyle="#334465";g.shadowBlur=7;g.shadowColor="#3d506e";
    g.beginPath();g.roundRect(12,8,72,109,[34,34,21,21]);g.roundRect(18,126,60,58,16);g.fill();
    g.shadowBlur=0;g.lineWidth=6;g.strokeStyle="#bac8dd";
    for(const y of [30,50,70,90,138,158]){
      g.beginPath();g.moveTo(24,y);g.lineTo(48,y+11);g.lineTo(72,y);g.stroke();
    }
    const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;return map;
  },[]);
  useEffect(()=>()=>sole.dispose(),[sole]);
  const marks=useRef<T.InstancedMesh>(null!);
  const steps=useMemo(()=>({
    prev:new T.Vector3(),last:-1,beat:-1,feet:[null,null] as (T.Object3D|null)[],contact:new T.Vector3(),index:0,tmp:new T.Object3D(),
    slots:Array.from({length:32},()=>({p:new T.Vector3(),yaw:0,time:-100}))
  }),[]);
  useFrame(({clock})=>{
    const p=live.player, t=clock.elapsedTime;
    const dist=steps.prev.distanceTo(p);
    steps.prev.copy(p);
    // Stamp on the planted foot, once per half cycle. Gait changes
    // and teleports must not produce overlapping prints or double sounds.
    const a=actor.current,clip=a?.current();
    const moving=clip==="Walk_Loop"||clip==="Jog_Fwd_Loop"||clip==="Sprint_Loop";
    if(a&&moving&&grounded.current&&!sled.run&&dist<.65&&dist>.0004){
      const beat=(a.phase()+(clip==="Walk_Loop"?.89:.93))%1<.5?0:1;
      if(beat!==steps.beat&&t-steps.last>.217){
        steps.last=t;
        const foot=steps.feet[beat]??=a.root.getObjectByName(beat?"ball_r":"ball_l")??null;
        if(foot)foot.getWorldPosition(steps.contact);
        else steps.contact.copy(p);
        const {x,z}=steps.contact;
        const snow=z<100&&!onStreet(x,z)&&((x-LAKE.x)/LAKE.rx)**2+((z-LAKE.z)/LAKE.rz)**2>1;
        const side=beat?-1:1;
        footstep(snow,side);
        if(snow&&Math.abs(p.y-height(x,z))<.28){
          const slot=steps.slots[steps.index++%steps.slots.length];
          slot.p.set(x,height(x,z)+.035,z);
          slot.yaw=live.playerYaw+side*.09;slot.time=t;
        }
      }
      steps.beat=beat;
    }else steps.beat=-1;
    const d=steps.tmp;
    let count=0,flakes=0;
    for(const s of steps.slots){
      if(t-s.time>=11)continue;
      const shrink=1-T.MathUtils.smoothstep(t-s.time,7,11);
      d.position.copy(s.p);
      const {x,z}=s.p;
      const slopeX=(height(x+.1,z)-height(x-.1,z))*5,slopeZ=(height(x,z+.1)-height(x,z-.1))*5;
      d.rotation.set(-Math.PI/2-Math.atan(slopeZ),0,Math.atan(slopeX),"ZXY");
      d.rotateZ(s.yaw);
      d.scale.set(.166*shrink,.332*shrink,1);
      d.updateMatrix();
      marks.current.setMatrixAt(count++,d.matrix);
      const age=t-s.time;
      if(age<.36&&!live.constrained)for(let j=0;j<10&&flakes<30;j++){
        const angle=s.yaw+Math.sin(j*4.7)*1.12;
        const h=age*(1.05+.76*Math.cos(j*1.93)-4.9*age);
        if(h<0)continue;
        const r=age*(.36+.11*j);
        d.position.set(x-r*Math.sin(angle),s.p.y+h,z-r*Math.cos(angle));
        d.scale.setScalar((.019+.008*Math.sin(j))*(1-age/.36));
        d.updateMatrix();spray.current.setMatrixAt(flakes++,d.matrix);
      }
    }
    spray.current.count=flakes;
    if(flakes)spray.current.instanceMatrix.needsUpdate=true;
    marks.current.count=count;
    if(count)marks.current.instanceMatrix.needsUpdate=true;
  });
  return <><instancedMesh ref={spray} args={[undefined,undefined,30]} frustumCulled={false}>
    <icosahedronGeometry args={[1,0]}/><meshBasicMaterial color="#ecf6ff" transparent opacity={.71} depthWrite={false}/>
  </instancedMesh><instancedMesh ref={marks} args={[undefined,undefined,32]} frustumCulled={false}>
    <planeGeometry/>
    <meshBasicMaterial map={sole} transparent opacity={.45} depthWrite={false} polygonOffset polygonOffsetFactor={-2}/>
  </instancedMesh></>;
}
