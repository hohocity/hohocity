import {LightCue} from "./LocalLights";
import {useFrame} from "@react-three/fiber";
import {CuboidCollider,RigidBody} from "@react-three/rapier";
import {RoundedBox} from "@react-three/drei";
import {useMemo,useRef} from "react";
import * as T from "three";
import {Actor,type ActorApi} from "./Actor";
import {sfx} from "./audio";
import {useProp} from "./Town3";
import {ANCHOR} from "./world";

const gold=new T.MeshStandardMaterial({color:0xf1bc57,metalness:.72,roughness:.29});
const enamel=new T.MeshStandardMaterial({color:0x73151b,metalness:.21,roughness:.36});
const pine=new T.MeshStandardMaterial({color:0x143d38,roughness:.51});
const iron=new T.MeshStandardMaterial({color:0x5f5756,metalness:.65,roughness:.43});
const smooth=T.MathUtils.smoothstep;

// Hinged lid with two ribbon loops. The same package opens in the square
// and closes on the dispatch belt.
export function Parcel({lid}:{lid:React.RefObject<T.Group|null>}){
  return <>
    {[-1,1].map(i=><group key={i}>
      <mesh material={pine} position={[0,.31,.405*i]}><boxGeometry args={[.84,.62,.035]}/></mesh>
      <mesh material={pine} position={[.405*i,.31,0]}><boxGeometry args={[.035,.62,.82]}/></mesh>
      <mesh material={gold} position={[0,.31,.425*i]}><boxGeometry args={[.11,.62,.009]}/></mesh>
      <mesh material={gold} position={[.425*i,.31,0]}><boxGeometry args={[.009,.62,.11]}/></mesh>
    </group>)}
    <mesh material={pine} position={[0,.02,0]}><boxGeometry args={[.83,.04,.83]}/></mesh>
    <group ref={lid} position={[0,.62,-.42]}>
      <RoundedBox args={[.88,.15,.88]} radius={.018} position={[0,.04,.42]} material={enamel}/>
      <mesh material={gold} position={[0,.04,.42]}><boxGeometry args={[.115,.159,.888]}/></mesh>
      <mesh material={gold} position={[0,.04,.42]}><boxGeometry args={[.888,.159,.115]}/></mesh>
      {[-1,1].map(i=><mesh key={i} material={gold} position={[.12*i,.19,.42]} rotation={[0,.14,i*.38]} scale={[1,.49,1.45]}>
        <torusGeometry args={[.13,.024,8,24]}/>
      </mesh>)}
    </group>
  </>;
}

// Extend the factory belt through the gate so all of the wrapping is visible.
const gate=ANCHOR("conveyor_end")!;
export function Workshop({start,count}:{start?:number;count:number}){
  const ingot=useProp("ingot");
  const bars=useMemo(()=>Array.from({length:6},()=>ingot.clone(true)),[ingot]);
  const roller=useRef<T.InstancedMesh>(null!),press=useRef<T.Group>(null!);
  const lid=useRef<T.Group>(null!),parcel=useRef<T.Group>(null!),worker=useRef<ActorApi>(null);
  const flash=useRef<T.PointLight>(null!),sound=useRef(0);
  const dummy=useMemo(()=>new T.Object3D(),[]);
  useFrame(()=>{
    const t=start==null?-1:(performance.now()-start)*.001;
    if(t<.5)sound.current=0;
    const run=t<0?0:Math.min(t,6.5);
    for(let i=0;i<27;i++){
      dummy.position.set(0,.015,.16*i);
      dummy.rotation.set(run*8,0,Math.PI/2);
      dummy.updateMatrix();
      roller.current.setMatrixAt(i,dummy.matrix);
    }
    roller.current.instanceMatrix.needsUpdate=true;
    bars.forEach((b,i)=>{
      const u=(t-i*.41)/2.32;
      b.visible=i<count && u>0 && u<1;
      if(!b.visible)return;
      b.position.set(0,.093+.47*smooth(u,.57,.87),u*2.64);
      b.rotation.x=Math.sin(u*Math.PI)*.12;
      b.scale.setScalar(.87*(1-smooth(u,.91,1)));
    });
    const close=smooth(t,4.43,4.98),out=smooth(t,5.25,6.72);
    parcel.current.visible=t>=0;
    parcel.current.position.set(0,.094,2.59+out*1.35);
    parcel.current.scale.setScalar(1-smooth(t,7.05,7.48));
    lid.current.rotation.x=-2.35*(1-close);
    press.current.position.y=1.66-.65*(smooth(t,4.58,5)-smooth(t,5.1,5.55));
    flash.current.intensity=4+22*Math.exp(-Math.abs(t-5)*9);
    if(t>=5 && !sound.current){sound.current=1;sfx("bell",22);}
    worker.current?.play(t>3.84&&t<5.36?"Interact":t>=5.36?"Yes":"Idle_FoldArms_Loop",.22);
  });
  return <group position={gate.p} rotation-y={gate.yaw}>
    <RigidBody type="fixed" colliders={false}>
      <CuboidCollider args={[.62,.44,2.16]} position={[0,-.15,2.05]}/>
    </RigidBody>
    <instancedMesh ref={roller} args={[undefined,iron,27]} frustumCulled={false}>
      <cylinderGeometry args={[.076,.076,1.1,12]}/>
    </instancedMesh>
    {[-.59,.59].map(x=><group key={x} position-x={x}>
      <RoundedBox material={pine} args={[.1,.25,4.42]} radius={.025} position={[0,-.064,2.04]}/>
      <mesh material={gold} position={[0,.066,2.04]}><boxGeometry args={[.107,.022,4.43]}/></mesh>
      {[.25,2.6,4].map(z=><mesh key={z} material={iron} position={[0,-.35,z]}><boxGeometry args={[.12,.62,.14]}/></mesh>)}
      <mesh material={enamel} position={[0,1,2.6]}><cylinderGeometry args={[.068,.092,2,16]}/></mesh>
      {[.13,1.82].map(y=><mesh key={y} position={[0,y,2.6]} material={gold}><cylinderGeometry args={[.11,.11,.1,16]}/></mesh>)}
    </group>)}
    <RoundedBox material={enamel} position={[0,1.98,2.6]} args={[1.48,.26,.42]} radius={.057}/>
    <group ref={press} position={[0,1.66,2.6]}>
      <mesh material={gold} position={[0,.43,0]}><cylinderGeometry args={[.075,.075,.83,20]}/></mesh>
      <RoundedBox args={[.97,.08,.62]} radius={.022} material={gold}/>
    </group>
    <LightCue ref={flash} position={[0,1.6,2.02]} color="#ffbb65" distance={5}/>
    <group position={[.96,-.55,1.49]} rotation-y={-Math.PI/2}><Actor ref={worker} name="elf2" initial="Idle_FoldArms_Loop"/></group>
    {bars.map((bar,i)=><primitive key={i} object={bar}/>)}
    <group ref={parcel} rotation-y={Math.PI/2}><Parcel lid={lid}/></group>
  </group>;
}
