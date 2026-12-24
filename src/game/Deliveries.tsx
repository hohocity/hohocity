import {useFrame} from "@react-three/fiber";
import {CuboidCollider,RigidBody} from "@react-three/rapier";
import {useEffect,useMemo,useRef,useState} from "react";
import * as T from "three";
import {Actor,type ActorApi} from "./Actor";
import {Batch,finish} from "./RailSquare";
import {grip} from "./Furnace";
import {merchants} from "./TradingPost";
import {banner,hud,live} from "./state";
import {height,STALLS} from "./world";
import {useStore} from "../data";
import {sfx} from "./audio";
import {fx} from "./Town3";
import {input,resetInput} from "./input";
import {director} from "./director";
import {outings} from "./outings";
import {sled} from "./MiniGames";
import {six} from "../router";
import type {CastName} from "./assets";
const land=[[18,42],[24,42],[30,42],[24,48],[18,54],[24,54],[-24,-42],[-18,-42],[-12,-42],[-24,-48],[-18,-48],[-12,-48]];
const storage="np.homes.99901";
const smooth=T.MathUtils.smoothstep;
const tokens=[...six].sort((a,b)=>b.w-a.w);
const V=T.Vector3;
type Purchase=typeof live.deliveries[number];
function history():string[]{
  try{return JSON.parse(localStorage.getItem(storage)??"[]").filter((x:string)=>/^0x[a-f0-9]{64}$/.test(x)).slice(-96)}catch{return []}
}
function lodge(index:number){
  const b=new Batch(),pine=0x134134,brass=0xc19858,snow=0xe4ecfa,dark=0x241f20;
  const brick=[0x974734,0x9f7758,0x43635d,0x723631,0x525666,0x685246][index%6];
  b.block(0x534947,0,-.27,0,4.51,1.16,3.83);
  b.block(brick,0,1.62,0,4.22,2.98,3.66);
  for(let i=0;i<16;i++)b.block(brick,0,3.1+i*.111,0,4.18-i*.257,.119,3.65);
  for(const s of [-1,1]){
    b.block(dark,s*1.17,3.92,0,3.18,.28,4.47,-s*.72);
    b.block(snow,s*1.2,4.063,0,3.27,.19,4.54,-s*.72);
    b.block(brass,s*1.21,3.88,2.26,3.26,.065,.09,-s*.72);
    for(let i=0;i<12;i++)b.lamp(s*(.09+i*.195),4.81-i*.171,2.269,.034);
    for(const z of [-1,1]){
      b.block(dark,s*2.06,1.62,z*1.8,.17,3.1,.17);
      b.block(0xffb663,s*2.132,1.88,z*.82,.052,1.14,.91,0,2.35);
      b.block(dark,s*2.164,1.88,z*.82,.063,1.18,.051);
    }
    b.block(dark,s*1.31,1.78,1.87,1.11,1.51,.11);
    b.block(0xffb663,s*1.31,1.78,1.946,.94,1.29,.061,0,3.6);
    b.block(dark,s*1.31,1.78,2,.052,1.32,.051);
    for(const h of [1.51,1.99])b.block(dark,s*1.31,h,2,1,.049,.063);
    b.block(snow,s*1.31,1.04,2,1.26,.109,.38);
    b.block(dark,s*.72,1.47,2.39,.089,2.38,.089);
  }
  b.block(0xffbc6a,0,3.56,1.91,.66,.66,.12,.785,2.67);
  b.block(0x763927,-1.48,4.21,-1,.55,1.9,.68);
  b.block(snow,-1.48,5.18,-1,.69,.16,.82);
  b.block(pine,0,1.42,1.91,1.16,2.29,.16);
  b.block(0xffc06e,0,2.07,2.003,.69,.48,.03,0,2.61);
  b.block(pine,0,2.71,2.13,1.82,.19,1.11);
  b.block(snow,0,2.83,2.13,1.86,.11,1.12);
  b.lamp(0,2.54,2.38,.09);
  b.block(0x685f57,0,.098,2.17,1.91,.39,.88);
  return finish(b);
}
function Cottage({i,fall}:{i:number;fall:boolean}){
  const house=useMemo(()=>lodge(i),[i]),[x,z]=land[i],y=height(x,z);
  const g=useRef<T.Group>(null!),dust=useRef<T.InstancedMesh>(null!),wave=useRef<T.Mesh>(null!);
  const d=useMemo(()=>new T.Object3D(),[]);
  const elapsed=useRef(0),strike=useRef(false);
  const [landed,landedSet]=useState(!fall);
  useEffect(()=>{
    if(!landed)return;
    // A purchase can create a cottage while a visitor is standing on its plot.
    const p=live.player,dir=z>0?-1:1;
    if(Math.abs(p.x-x)<2.7&&Math.abs(p.z-z)<2.45)
      live.warp={x,z:z+3*dir,yaw:dir>0?0:Math.PI};
  },[landed,x,z]);
  useFrame((_,dt)=>{
    if(!fall)return;
    const u=(elapsed.current+=Math.min(.06,dt))-1.54;
    g.current.position.y=u<0?14*(1-(1+u/1.54)**2):.095*Math.abs(Math.sin(u*14))*Math.exp(-u*5);
    g.current.rotation.y=-.16*(1-smooth(u,-1.54,0));
    if(u>0&&!strike.current){strike.current=true;landedSet(true);sfx("land");sfx("bell",28);fx.bell=1}
    const m=dust.current;
    m.visible=wave.current.visible=u>=0&&u<1.87;
    if(!m.visible)return;
    wave.current.scale.setScalar(2.25+u*3);
    (wave.current.material as T.MeshBasicMaterial).opacity=.72*(1-smooth(u,0,1.34));
    for(let j=0;j<132;j++){
      const a=j*2.4,r=2.02+u*(1.3+Math.sin(j)*1.24);
      d.position.set(r*Math.sin(a),.17+Math.max(0,u*(4.3+2.7*Math.cos(9*j)-4.8*u)),r*Math.cos(a));
      d.rotation.set(a,u*3,a*2);
      d.scale.setScalar((.045+.1*Math.abs(Math.cos(j)))*(1-smooth(u,.39,1.68)));
      d.updateMatrix();m.setMatrixAt(j,d.matrix);
    }
    m.instanceMatrix.needsUpdate=true;
  });
  return <group position={[x,y,z]} rotation-y={z>0?Math.PI:0}>
    <group ref={g} position-y={fall?14:0}><primitive object={house}/></group>
    {fall?<><instancedMesh args={[undefined,undefined,132]} visible={false} ref={dust} frustumCulled={false}><icosahedronGeometry args={[1,0]}/><meshBasicMaterial color={[1.61,1.48,1.15]}/></instancedMesh>
      <mesh ref={wave} visible={false} position-y={.18} rotation-x={-Math.PI/2}><ringGeometry args={[.98,1,64]}/><meshBasicMaterial color="#ffce86" transparent depthWrite={false}/></mesh></>:null}
    {landed&&<RigidBody colliders={false} type="fixed"><CuboidCollider args={[2.29,2.1,2]} position={[0,1.64,0]}/></RigidBody>}
  </group>
}
function Handoff({purchase,done}:{purchase:Purchase;done:()=>void}){
  const index=Math.max(0,tokens.findIndex(l=>l.s===purchase.symbol));
  const stall=STALLS[index],buyer=useRef<ActorApi>(null),box=useRef<T.Group>(null!),lid=useRef<T.Group>(null!),ribbon=useRef<T.Group>(null!);
  const stage=useRef<T.Group>(null!),elapsed=useRef(0),step=useRef(0);
  const [hand,receiver,eye,focus]=useMemo(()=>[new V(),new V(),new V(),new V()],[]);
  useFrame(({camera},dt)=>{
    const t=elapsed.current+=Math.min(.06,dt);
    const staff=merchants.get(index);
    if(t<1.41&&step.current===0){staff?.play("Idle_Loop",.18);sfx("factory",31);step.current++}
    if(t>1.43&&step.current===1){staff?.play("Idle_Talking_Loop",.24);sfx("unwrap",26);step.current++}
    if(t>2.27&&step.current===2){buyer.current?.play("Yes",.19,true,.83);step.current++}
    const g=stage.current;
    if(staff){
      staff.root.position.set(-.37,-.16,2.26);
      staff.root.rotation.y=1.46;
    }
    const progress=smooth(t,1.31,3.38);
    const h=1.14+.14*Math.sin(progress*Math.PI);
    box.current.position.set(-.29+.57*progress,h,.37);
    box.current.rotation.y=.16-.31*progress;
    function hold(person:ActorApi|null|undefined,dir:number,weight:number){
      if(!person)return;
      for(const side of ["l","r"] as const){
        const z=(side==="l"?-1:1)*dir;
        const goal=g.localToWorld(hand.set(box.current.position.x-.15*dir,h-.07,.37+z*.141));
        person.root.getObjectByName("hand_"+side)!.getWorldPosition(receiver);
        grip(person.root,side,receiver.lerp(goal,weight),new V(0,-1,z*.53).applyAxisAngle(new V(0,1,0),stall.yaw));
      }
    }
    hold(staff,1,1-smooth(progress,.5,.87));
    hold(buyer.current,-1,smooth(progress,.12,.46));
    lid.current.position.y=.135+.41*(1-smooth(t,.28,.93));
    ribbon.current.scale.setScalar(smooth(t,.79,1.31));
    camera.position.copy(g.localToWorld(eye.set(-.49+.98*progress,1.57,2.28+.5*progress)));
    camera.lookAt(g.localToWorld(focus.set(0,1.22,.33)));
    if(t>=3.85){
      if(staff){staff.root.position.set(0,0,0);staff.root.rotation.y=0;staff.play("Idle_Loop")}
      done()
    }
  });
  return <group ref={stage} position={[stall.x,0,stall.z]} rotation-y={stall.yaw}>
    <group position={[.63,.045,.34]} rotation-y={-1.46}><Actor ref={buyer} name={hud().char as CastName}/></group>
    <group ref={box}>
      <mesh><boxGeometry args={[.4,.29,.35]}/><meshStandardMaterial color="#932232"/></mesh>
      <group ref={lid}><mesh><boxGeometry args={[.421,.078,.37]}/><meshStandardMaterial color="#bd3233"/></mesh></group>
      <group ref={ribbon}>
        {[-1,1].map(s=><mesh key={s} position={[.063*s,.212,0]} rotation-z={s*.49} scale={[1,.5,1]}><torusGeometry args={[.066,.014,6,20]}/><meshStandardMaterial color="#ffc962"/></mesh>)}
        <mesh><boxGeometry args={[.067,.36,.38]}/><meshStandardMaterial color="#f5b746"/></mesh>
        <mesh><boxGeometry args={[.43,.36,.056]}/><meshStandardMaterial color="#f5b746"/></mesh>
      </group>
    </group>
  </group>
}

export function Deliveries(){
  const publicBuilds=useStore(s=>s.state?.builds);
  const [local,save]=useState(history);
  const [order,set]=useState<Purchase|null>(null);
  const [fall,drop]=useState(-1);
  const time=useRef(0),saved=useRef<T.Camera|null>(null);
  const houses=useMemo(()=>[...new Set([...(publicBuilds??[]),...local])].slice(-96),[local,publicBuilds]);
  useEffect(()=>()=>{live.cinematic=false},[]);
  useFrame(({camera},dt)=>{
    if(!order){
      if(!live.deliveries.length||hud().menu||!hud().ready||live.rail.riding||outings.id||sled.run)return;
      const purchase=live.deliveries.shift()!;
      if(local.includes(purchase.hash))return;
      saved.current=camera.clone();
      live.cinematic=true;resetInput();input.enabled=false;
      set(purchase);time.current=0;
      return;
    }
    if(fall<0)return;
    const t=time.current+=Math.min(.06,dt);
    const [x,z]=land[fall],y=height(x,z),s=z>0?-1:1;
    const lift=1-smooth(t,0,1.63);
    const shock=Math.exp(-Math.abs(t-1.54)*11)*Math.sin(t*61)*.149;
    camera.position.set(x+s*(3.62-t*1.22),y+3.1+lift*6.45+shock,z+s*(9.3+.54*t));
    camera.lookAt(x,y+2.06+lift*9,z);
    if(t>3.92){
      if(saved.current){camera.position.copy(saved.current.position);camera.quaternion.copy(saved.current.quaternion)}
      live.cinematic=false;resetInput();input.enabled=!hud().menu&&!director.on;
      set(null);drop(-1);banner(order.symbol+" delivered","Cottage "+(fall+1)+" · "+houses.length+" confirmed deliveries. Receipt in the exchange.");
    }
  });
  const launch=()=>{
    if(!order)return;
    const list=[...local,order.hash].slice(-96);
    try{localStorage.setItem(storage,JSON.stringify(list))}catch{}
    const i=houses.indexOf(order.hash);
    save(list);drop((i<0?houses.length:i)%land.length);sfx("drop");
  };
  return <>
    {order&&fall<0&&<Handoff purchase={order} done={launch}/>}
    {land.slice(0,Math.min(land.length,houses.length)).map((_,i)=><Cottage key={i+"-"+(i===fall)} i={i} fall={i===fall}/>)}
  </>;
}
