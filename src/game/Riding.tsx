import {useFrame} from "@react-three/fiber";
import {useMemo,useRef,useState} from "react";
import * as T from "three";
import {Actor} from "./Actor";
import {ReindeerModel} from "./Reindeer";
import {outings} from "./outings";
import {live,hud} from "./state";
import {height} from "./world";
import type {CastName} from "./assets";

const V=T.Vector3;
// Saddle and pelvis share a coordinate frame even when Rapier interpolates the
// original player capsule between physics ticks.
export function Mount(){
 const mount=useRef<T.Group>(null!),seat=useRef<T.Group>(null!);
 const [gait,setGait]=useState("Idle");
 const reins=useMemo(()=>[-1,1].map(()=>new T.Mesh(new T.CylinderGeometry(.009,.008,1,7),new T.MeshStandardMaterial({color:"#622b15",roughness:.65}))),[]);
 const collar=useMemo(()=>new V(),[]);
 const up=useMemo(()=>new V(0,1,0),[]);
 const scratch=useMemo(()=>({p:new V(),q:new V(),target:new V(),rot:new T.Quaternion(),}),[]);
 const fit=useMemo(()=>{
   let surface:T.SkinnedMesh|undefined;
   const indices:number[]=[];
   return (animal:T.Group)=>{
     if(!seat.current)return;
     if(!surface){
       surface=animal.getObjectByProperty("isSkinnedMesh",true) as T.SkinnedMesh;
       if(!surface)return;
       const pos=surface.geometry.getAttribute("position");
       for(const z of [-.27,.03,.69]){
         let best=-Infinity,index=0;
         for(let i=0;i<pos.count;i++){
           const y=pos.getY(i)-3*Math.abs(pos.getZ(i)-z)-Math.abs(pos.getX(i));
           if(y>best){best=y;index=i}
         }
         indices.push(index);
       }
     }
     animal.updateWorldMatrix(true,false);
     animal.updateMatrixWorld(true);
     const {p,q}=scratch;
     surface.getVertexPosition(indices[0],p);
     surface.getVertexPosition(indices[1],q);
     mount.current.worldToLocal(surface.localToWorld(p));
     mount.current.worldToLocal(surface.localToWorld(q));
     surface.getVertexPosition(indices[2],collar);
     mount.current.worldToLocal(surface.localToWorld(collar));
     collar.y-=.19;
     seat.current.position.set(0,T.MathUtils.clamp(.5*(p.y+q.y),.84,1.27)+.018,.5*(p.z+q.z));
     seat.current.rotation.x=T.MathUtils.clamp(Math.atan2(p.y-q.y,.3),-.18,.18);
   };
 },[scratch,collar,reins,up]);
 const pose=useMemo(()=>{
   const cache=new Map<string,T.Object3D>();
   return (root:T.Group)=>{
     const bone=(id:string)=>{
       let b=cache.get(id);
       if(!b){b=root.getObjectByName(id);if(b)cache.set(id,b)}
       return b;
     };
     const hip=bone("pelvis");if(!hip||!root.parent)return;
     const {p,q,target,rot}=scratch;
     root.rotation.x=.085+Math.min(1,outings.speed/8)*.17;
     root.position.set(0,0,0);
     root.parent.worldToLocal(hip.getWorldPosition(p));
     root.position.set(-p.x,.134-p.y,-.04-p.z);
     // Aim each segment in its parent's space, preserving bone lengths.
     const aim=(from:string,to:string,x:number,y:number,z:number)=>{
       const a=bone(from),b=bone(to);
       if(!a?.parent||!b)return;
       root.parent!.localToWorld(target.set(x,y,z));
       a.parent.worldToLocal(target).sub(a.position).normalize();
       q.copy(b.position).applyQuaternion(a.quaternion).normalize();
       a.quaternion.premultiply(rot.setFromUnitVectors(q,target));
     };
     for(const s of [-1,1]){
       const suffix=s===1?"_l":"_r";
       aim("thigh"+suffix,"calf"+suffix,s*.43,-.125,.25);
       aim("calf"+suffix,"foot"+suffix,s*.395,-.53,.045);
       aim("upperarm"+suffix,"lowerarm"+suffix,s*.255,.38,.12);
       aim("lowerarm"+suffix,"hand"+suffix,s*.124,.29,.45);
       const hand=bone("hand"+suffix),strap=reins[s===1?1:0];
       if(hand&&mount.current){
         mount.current.worldToLocal(hand.getWorldPosition(p));
         target.copy(collar);target.x=s*.168;
         strap.position.lerpVectors(p,target,.5);
         strap.scale.y=q.subVectors(target,p).length();
         strap.quaternion.setFromUnitVectors(up,q.normalize());
       }
     }
   };
 },[scratch,collar,reins,up]);
 useFrame((_,dt)=>{
   const g=mount.current,p=live.player,h=live.playerYaw;
   if(!g)return;
   g.visible=outings.id==="stag";if(!g.visible)return;
   g.position.copy(p);
   const dx=Math.sin(h)*.56,dz=Math.cos(h)*.56;
   const tilt=Math.atan2(height(p.x-dx,p.z-dz)-height(p.x+dx,p.z+dz),1.12);
   g.rotation.set(T.MathUtils.damp(g.rotation.x,T.MathUtils.clamp(tilt,-.36,.36),9,dt),h,0,"YXZ");
   const next=outings.speed>4.1?"Run":outings.speed>.35?"Walk":"Idle";
   if(next!==gait)setGait(next);
 });
 return <group ref={mount}><ReindeerModel clip={gait} fit={fit}/>
   {reins.map((line,i)=><primitive key={i} object={line}/>)}
   <group ref={seat} position={[0,1.19,-.115]}>
    <mesh scale={[.302,.093,.329]} position={[0,-.072,0]}><sphereGeometry args={[1,28,16]}/><meshStandardMaterial color="#512113" roughness={.74}/></mesh>
    <mesh scale={[.29,.115,.085]} position={[0,.002,-.276]}><sphereGeometry args={[1,22,12]}/><meshStandardMaterial color="#673624"/></mesh>
    {[-1,1].map(s=><group key={s}>
      <mesh scale={[.038,.189,.227]} position={[s*.276,-.16,0]}><sphereGeometry args={[1,18,12]}/><meshStandardMaterial color="#65232a"/></mesh>
      <mesh position={[s*.342,-.275,.04]}><cylinderGeometry args={[.024,.016,.523,9]}/><meshStandardMaterial color="#44251b"/></mesh>
      <mesh position={[s*.352,-.498,.07]} rotation={[0,1.57,0]}><torusGeometry args={[.093,.013,8,18]}/><meshStandardMaterial metalness={.6} roughness={.33} color="#b18041"/></mesh>
    </group>)}
    <Actor name={hud().char as CastName} initial="Sitting_Idle_Loop" pose={pose}/>
   </group>
 </group>;
}

