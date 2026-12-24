// Residents on errands, skaters, carol singers and workshop staff.
import { useFrame } from "@react-three/fiber";
import { useMemo, useRef, useEffect } from "react";
import * as THREE from "three";
import { useStore } from "../data";
import { Actor, type ActorApi } from "./Actor";
import type { CastName } from "./assets";
import {rounds} from './routes';
import { LAKE, LM, height } from "./world";
import { useLantern } from "./Market";
import { live, setHud, hud, useHud } from "./state";
import {director} from "./director";
import gait from "./gait.json";

const FOLK: CastName[] = ["guide", "woman", "man2", "kid"];

// Track neighbours on the XZ plane. Route progress stays separate from
// lateral steps so a passer-by rejoins the same path after yielding.
const introductions=[
  ["Tomas","I’ve got one more parcel for the hall. Follow the lights, straight up Market Lane.","The stalls close before I finish this round. At least the oven stays warm."],
  ["Alec","The ticket booth is on the left under the bridge. Ask for the observation carriage.","The furnace is just across from the exchange. Give the fire a stir."],
  ["Otto","Six stalls, six tokens. Check the little brass signs below the counters.","I came for one present. You should see what I’m taking home."],
  ["Ada","There’s a carousel around the corner. You can ride the horses.","The view from the Ferris wheel is best just after sunset."],
  ["Felix","The sled run starts west of the tree. Watch that last gate.","A snowball flies farther if you aim just above the target."],
  ["Ines","Look for the little glints in the snow. There are five gifts to find today.","Santa’s counter is under the copper roof, at the end of this street."],
  ["Nils","The pond is past the carousel. The ice is good tonight.","I let the kids go first. That’s how you know the ice is thick enough."],
  ["Theo","The workshop’s on the other side of the tree. Listen for the bell.","The last train brought in a whole carriage of ribbons."],
  ["June","The baker swears those gingerbread houses are load-bearing.","For the market, take the street with the strings of lights."],
  ["Alex","A few more rehearsals and we’ll have the carols ready.","Come by the tree when the lamps are on. That’s when we sing."],
  ["Jonas","I’ve been packing toys since dawn. The conveyor’s just behind the station.","Keep an eye on that chimney when the furnace is going."],
  ["Pia","The best hiding spots are where the cobbles end.","If you see a present in the snow, get there before I do."],
];
const coats=["#34585a","#5c95a5","#335260","#b9424d","#49776a","#ba6953","#235043","#527eab","#305866","#7f5338","#5e786c","#644789"];
const angleDelta=(a:number,b:number)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));
type Crowd=THREE.Vector3[];
function Walker({i,cast,crowd}:{i:number;cast:CastName;crowd:Crowd}){
  const g=useRef<THREE.Group>(null!),a=useRef<ActorApi>(null!);
  const route=rounds[i],carrier=i===0;
  const stride=carrier?.99:i===2?.98:1.11+(i%4)*.081;
  const look=useRef(0);
  const phase=(i*.387)%1;
  const [name,line,other]=introductions[i];
  const walking=carrier?"Walk_Carry_Loop":i%3===1?"Walk_Formal_Loop":"Walk_Loop";
  const state=useRef({leg:0,travel:0,wait:0,v:stride,offset:0,angle:0,first:true,chat:0,said:0});
  useEffect(()=>{
    const key="resident-"+i;
    const spot={pos:crowd[i],r:1.86,label:"Talk to "+name,act:()=>{
      const s=state.current;
      if(s.chat>0)return;
      s.chat=3.7;
      const at=performance.now();
      setHud({speech:{name,text:s.said++%2?other:line,at}});
      setTimeout(()=>{if(hud().speech?.at===at)setHud({speech:null});},4100);
    }};
    live.interactables.set(key,spot);
    return ()=>{live.interactables.delete(key);};
  },[crowd,i,carrier,name,line,other]);
  const parcel=useRef<THREE.Group>(null!);
  const hands=useMemo(()=>({left:null as THREE.Object3D|null,right:null as THREE.Object3D|null,v:new THREE.Vector3()}),[]);
  const carry=(root:THREE.Group)=>{
    if(!parcel.current)return;
    hands.left??=root.getObjectByName("middle_01_l")??null;
    hands.right??=root.getObjectByName("middle_01_r")??null;
    if(!hands.left||!hands.right)return;
    const p=parcel.current.position;
    hands.left.getWorldPosition(p);
    hands.right.getWorldPosition(hands.v);
    root.worldToLocal(p.lerp(hands.v,.5));
    p.y+=.113;p.z+=.017;
  };
  useFrame((_,raw)=>{
    if(!g.current||!a.current)return;
    const s=state.current,dt=Math.min(.08,raw);
    const from=route[s.leg],to=route[(s.leg+1)%route.length];
    const dx=to[0]-from[0],dz=to[1]-from[1],len=Math.hypot(dx,dz);
    const ux=dx/len,uz=dz/len;
    const x=from[0]+s.travel*ux,z=from[1]+s.travel*uz;
    const tx=live.player.x-x,tz=live.player.z-z,range=Math.hypot(tx,tz);
    if(range>3.6||director.on){
      if(s.chat>0&&hud().speech?.name===name)setHud({speech:null});
      s.chat=0;
    }
    const talking=s.chat>0,waiting=s.wait>0||talking;
    let goal=Math.atan2(ux,uz);
    let step=0,pace=stride;
    if(waiting){
      s.v=0;
      if(talking){
        s.chat=Math.max(0,s.chat-dt);
        goal=Math.atan2(tx,tz);
        if(carrier)a.current.play(walking,.21,false,0);
        else a.current.play(s.chat>3.04?"Yes":s.chat>.5?"Idle_Talking_Loop":"Idle_Loop",.23);
      }else{
        s.wait=Math.max(0,s.wait-dt);
        goal=from[3]??goal;
        a.current.play(s.wait<.6?"Idle_Loop":from[4]??"Idle_Loop",.32);
      }
    }else{
      // Predict a crossing before the bodies touch. Give an approaching
      // pedestrian the right-hand side and a stationary player more room.
      for(let k=-1;k<crowd.length;k++){
        if(k===i)continue;
        const q=k<0?live.player:crowd[k];
        const rx=q.x-x,rz=q.z-z;
        const front=rx*ux+rz*uz,side=rx*uz-rz*ux;
        if(front<-.53||front>2.1||Math.abs(side)>1.07)continue;
        const space=k<0?.92:.69;
        const amount=(space-Math.abs(side))*(1-THREE.MathUtils.smoothstep(front,.64,2.1));
        if(amount>Math.abs(step))step=(side>.09?-1:1)*amount;
        if(front>.01&&front<1.1&&Math.abs(side-s.offset)<.43)pace*=.55;
      }
      const remaining=len-s.travel;
      const next=route[(s.leg+2)%route.length];
      const nextAngle=Math.atan2(next[0]-to[0],next[1]-to[1]);
      const bend=angleDelta(nextAngle,goal);
      const approach=1-THREE.MathUtils.smoothstep(remaining,0,.74);
      if(to[2])pace*=1-.89*approach;
      else{
        goal+=bend*.42*approach;
        pace*=1-.25*Math.abs(bend/Math.PI)*approach;
      }
      s.v=THREE.MathUtils.damp(s.v,pace,6,dt);
      s.travel=Math.min(len,s.travel+dt*s.v);
      a.current.play(walking,.26,false,THREE.MathUtils.clamp(s.v/gait[cast][walking],.27,1.92));
      if(s.travel>=len){
        s.leg=(s.leg+1)%route.length;s.travel=0;s.wait=to[2]??0;
        if(s.wait)s.v=0;
      }
    }
    if(!talking)s.offset=THREE.MathUtils.damp(s.offset,step,5.75,dt);
    const glance=angleDelta(Math.atan2(tx,tz),s.angle);
    const pass=!director.on&&range<3.4&&Math.abs(glance)<1.28;
    const focus=pass?glance*.55:angleDelta(goal,s.angle)*.28;
    look.current=THREE.MathUtils.damp(look.current,THREE.MathUtils.clamp(focus,-.53,.53),6,dt);
    const d=goal-s.angle;
    s.angle=s.first?goal:s.angle+Math.atan2(Math.sin(d),Math.cos(d))*(1-Math.exp(-dt*6));
    s.first=false;
    const px=x+Math.cos(s.angle)*s.offset,pz=z-Math.sin(s.angle)*s.offset;
    crowd[i].set(px,height(px,pz),pz);
    g.current.position.copy(crowd[i]);g.current.rotation.y=s.angle;
  });
  return <group ref={g} name={"Resident-"+i}>
    <Actor ref={a} name={cast} initial={walking} phase={phase} coat={coats[i]} look={look} pose={carrier?carry:undefined}/>
    {carrier&&<group ref={parcel}>
      <mesh><boxGeometry args={[.414,.281,.298]}/><meshStandardMaterial color="#782326" roughness={.57}/></mesh>
      <mesh><boxGeometry args={[.048,.287,.307]}/><meshStandardMaterial color="#d19f53" metalness={.51}/></mesh>
      <mesh><boxGeometry args={[.42,.287,.042]}/><meshStandardMaterial color="#d19f53" metalness={.51}/></mesh>
    </group>}
  </group>;
}

function Skater({ i }: { i: number }) {
  const g = useRef<THREE.Group>(null), a = useRef<ActorApi>(null);
  useFrame((st) => {
    if (!g.current) return;
    const t = st.clock.elapsedTime * (0.12 + (i % 3) * 0.03) + i * 1.3;
    const rx = LAKE.rx * (0.45 + (i % 3) * 0.13), rz = LAKE.rz * (0.45 + (i % 3) * 0.13);
    const x = LAKE.x + Math.cos(t) * rx, z = LAKE.z + Math.sin(t) * rz;
    g.current.position.set(x, LM.lake.y, z);
    g.current.rotation.y = Math.atan2(-Math.sin(t) * rx, Math.cos(t) * rz);
    g.current.rotation.order="YXZ";
    g.current.rotation.z=.105+.06*Math.sin(6*t);
    g.current.rotation.x=.045*Math.sin(12*t);
    a.current?.play("Skate_Loop", 0.4,false,.89+i*.065);
  });
  return <group ref={g}><Actor ref={a} name={FOLK[(i + 1) % FOLK.length]} initial="Skate_Loop" /></group>;
}

function Caroler({index,cast}:{index:number;cast:CastName}){
  const lantern=useLantern();
  const x=-5+index*1.3, z=9.5-Math.abs(index-1)*.5;
  return <>
    <group position={[x,height(x,z),z]} rotation-y={Math.PI*.8}>
      <Actor name={cast} initial="Idle_Lantern_Loop" pose={root=>{
        const hand=root.getObjectByName("middle_01_r");
        if(hand)hand.getWorldPosition(lantern.position);
        lantern.position.y-=.39;
        lantern.rotation.z=Math.sin(performance.now()*.002+index)*.046;
      }}/>
    </group>
    <primitive object={lantern}/>
  </>;
}

// Alternate speaker and listener. The listener nods after a phrase,
// then both turn towards a passer-by before resuming the conversation.
function Neighbours({x,z,first,second,offset}:{x:number;z:number;first:CastName;second:CastName;offset:number}){
  const a=useRef<ActorApi>(null),b=useRef<ActorApi>(null);
  const left=useRef(0),right=useRef(0);
  useFrame(({clock},dt)=>{
    const t=(clock.elapsedTime+offset)%15.2;
    const px=live.player.x-x,pz=live.player.z-z;
    const passing=!director.on&&Math.hypot(px,pz)<2.55;
    const listen=t<6.85;
    a.current?.play(passing?"Idle_Loop":listen?"Idle_Talking_Loop":t<9.1?"Yes":"Idle_FoldArms_Loop",.42,false,.89);
    b.current?.play(passing?"Yes":listen?(t>4.63?"Yes":"Idle_Loop"):t<13.66?"Idle_Talking_Loop":"Idle_Loop",.44,false,.953);
    const aim=THREE.MathUtils.clamp;
    left.current=THREE.MathUtils.damp(left.current,passing?aim(angleDelta(Math.atan2(px+.62,pz),1.27),-.65,.65):.2,4,dt);
    right.current=THREE.MathUtils.damp(right.current,passing?aim(angleDelta(Math.atan2(px-.62,pz),-1.27),-.65,.65):-.2,4,dt);
  });
  return <group position={[x,height(x,z),z]}>
    <group position={[-.62,0,0]} rotation-y={1.27}><Actor ref={a} name={first} look={left} coat="#305171" phase={.29}/></group>
    <group position={[.62,0,.04]} rotation-y={-1.27}><Actor ref={b} name={second} look={right} coat="#953e30" phase={.67}/></group>
  </group>;
}

function Placed({ cast, x, z, yaw, clip, scale = 1 }: { cast: CastName; x: number; z: number; yaw: number; clip: string; scale?: number }) {
  return <group position={[x, height(x, z), z]} rotation={[0, yaw, 0]} scale={scale}><Actor name={cast} initial={clip} /></group>;
}

export function Npcs() {
  const traders = useStore((s) => s.state?.ambient.traders1h ?? 0);
  const low=useStore(s=>s.lowGfx);
  const n=low?8:Math.max(10,Math.min(rounds.length,traders));
  const crowd=useMemo(()=>rounds.slice(0,n).map(r=>new THREE.Vector3(r[0][0],0,r[0][1])),[n]);
  const hero=useHud(s=>s.char);
  const walkers:CastName[]=["warden","guide","man2","tailor","kid","woman","man2",hero==="man"?"woman":"man","tailor","guide","warden","kid"];
  useEffect(()=>{live.customers=crowd;return ()=>{live.customers=[];};},[crowd]);
  const w = LM.workshop;
  return (
    <>
      {walkers.slice(0,n).map((c, i) => <Walker crowd={crowd} key={i} i={i} cast={c} />)}
      {[0, 1, 2].map((i) => <Skater key={i} i={i} />)}
      {/* carolers with lanterns by the tree, Santa greeting the square */}
      {[0, 1, 2].map((k) => <Caroler key={k} index={k} cast={(["tailor","man","kid"] as CastName[])[k]}/>)}
      <Placed cast="santa" x={3.2} z={8.5} yaw={Math.PI * 0.85} clip="Idle_Talking_Loop" />
      <Placed cast="elf" x={w.x + 4} z={w.z + 5} yaw={w.yaw} clip="Idle_Talking_Loop" />
      <Placed cast="elf" x={w.x - 3} z={w.z + 6} yaw={w.yaw + 0.5} clip="Idle_FoldArms_Loop" />
      <Placed cast="elf2" x={LM.factory.x + 3} z={LM.factory.z + 9} yaw={0} clip="Idle_FoldArms_Loop" />
      {!low&&<>
        <Neighbours x={4.26} z={-22.64} first="warden" second="tailor" offset={.48}/>
        <Neighbours x={3.61} z={38.3} first="guide" second="man" offset={7.65}/>
      </>}
    </>
  );
}
