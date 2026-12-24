import {useEffect,useRef,useState} from "react";
import {useFrame} from "@react-three/fiber";
import * as T from "three";
import {live,hud,setHud} from "./state";
import {input} from "./input";
import {tours,outings as a,startTour,endTour} from "./outings";
import {fx,useProp} from "./Town3";
import {sfx} from "./audio";
import {height} from "./world";
import {director} from "./director";
import {Mount} from "./Riding";
import {MailCoach} from "./Events";
import type {CastName} from "./assets";
import {RigidBody,CuboidCollider} from "@react-three/rapier";
const V=T.Vector3;
const path=new T.CatmullRomCurve3([[-2.4,.02,-21],[-2.4,1.3,-16],[6,22,-8],[40,25,6],[34,24,39],[0,23,44],[-33,24,22],[-45,27,-8],[-24,26,-38],[-2.4,19,-32],[-2.4,1.6,-24]].map(v=>new V(...v)),true);
path.arcLengthDivisions=700;
const drops=[.145,.295,.46,.63,.795];
const points=drops.map(t=>path.getPointAt(t));
function Flight({on}:{on:boolean}){
  const ship=useRef<T.Group>(null!),parcel=useProp("gift");
  const drop=useRef<T.Group>(null!);
  const target=useRef<T.Mesh>(null!);
  useFrame(()=>{
    const hull=ship.current;
    if(a.id!=="flight"){
      hull.position.copy(path.points[0]);hull.rotation.set(0,0,0);
      drop.current.visible=target.current.visible=false;
      return;
    }
    const u=Math.min(1,a.time/38);
    path.getPointAt(u,a.ride);
    const dir=path.getTangentAt(u);
    a.yaw=Math.atan2(dir.x,dir.z);
    hull.position.copy(a.ride);
    const lift=Math.min(1,6*a.ride.y/16);
    hull.rotation.set(-dir.y*.46*lift,a.yaw,.07*Math.sin(u*20)*lift,"YXZ");
    target.current.visible=a.index<5;
    if(a.index<5){
      target.current.position.copy(points[a.index]);target.current.position.y-=3.2;
      target.current.rotation.z=a.time;target.current.rotation.x=1.04;
    }
    drop.current.visible=a.pulse>0&&a.time-a.pulse<1.35;
    if(drop.current.visible){
      drop.current.position.copy(a.target);
      drop.current.position.y-=9.2*(a.time-a.pulse)**2;
      drop.current.rotation.y=a.time*3;
    }
  });
  return <>{!on&&<RigidBody type="fixed" colliders={false}>
    {[0,1,2,3].map(i=><CuboidCollider key={i} args={[.36,.95,.94]} position={[i%2?-1.6:-3.2,.95,i<2?-17.6:-15]}/>)}
  </RigidBody>}<group ref={ship}><MailCoach running={on} passenger={on?hud().char as CastName:undefined}/></group><group ref={drop}><primitive object={parcel}/></group>
  <mesh ref={target} rotation-x={Math.PI/2}><torusGeometry args={[3,.11,6,42]}/><meshBasicMaterial color={[3,1.7,.35]}/></mesh></>
}
export function Activities(){
  const lantern=useRef<T.Group>(null!);
  const [mode,set]=useState(""),marker=useRef<T.Group>(null!),box=useRef<T.Group>(null!);
  const gift=useProp("gift"),last=useRef(0);
  useEffect(()=>{
    for(const t of tours){
      const [,title,x,z]=t;
      live.interactables.set(t[0],{pos:new V(x,height(x,z),z),label:t[0]==="loop"?"Board the Aurora Line · City Loop":title,r:t[0]==="flight"?2.3:2.45,act:()=>startTour(t)});
    }
    return ()=>{for(const t of tours)live.interactables.delete(t[0])};
  },[]);
  useFrame(({camera,clock},dt)=>{
    if(mode!==a.id)set(a.id);
    const p=live.player,g=marker.current;
    lantern.current.visible=a.id==="lights";
    g.visible=!!a.guide;
    box.current.visible=false;
    if(a.guide){
      g.position.copy(a.beacon);g.rotation.y=clock.elapsedTime;
      if(Math.hypot(p.x-a.beacon.x,p.z-a.beacon.z)<a.guide.radius){setHud({quest:"Arrived · "+a.guide.name});a.guide=null;live.markers.delete("waypoint")}
    }
    if(!a.id)return;
    if(director.on){endTour();return}
    if(!input.enabled||hud().menu)return;
    a.time+=Math.min(dt,.1);
    const t=a.time,press=a.pressed;
    a.pressed=false;
    const say=(text:string)=>{
      if(clock.elapsedTime-last.current<.09)return;
      last.current=clock.elapsedTime;
      if(hud().quest!==text)setHud({quest:text});
    };
    const fault=()=>{sfx("splat",36);if(--a.lives<=0)endTour(false,"Three misses. Try again.")};
    const hit=()=>{sfx("bell",29);a.index++};
    const show=(x:number,y:number,z:number)=>{
      g.visible=true;g.position.set(x,y,z);g.rotation.y=clock.elapsedTime;
      live.markers.set("tour",{x,z,kind:"waypoint"});
    };
    if(a.id==="flight"){
      const diff=38*drops[a.index]-t;
      if(a.index<5){
        say("Sleigh mail · "+a.score+"/5 · "+(Math.abs(diff)<=.86?"Drop now!":"Target in "+Math.max(0,diff).toFixed(1)+"s"));
        a.prompt="Release parcel";
        if(press&&Math.abs(diff)<=.86){
          a.score++;a.pulse=t;a.target.copy(a.ride);hit();sfx("drop");
        }else if(diff<-.86||press&&diff<2){a.index++;sfx("splat",36)}
      }else say("Sleigh mail · "+a.score+"/5 · Returning to port");
      if(t>38)endTour(a.score>0,"No deliveries. Try again.");
    }else if(a.id==="loop"){
      a.prompt="Leave the train";
      say("Aurora Line · "+Math.ceil(56-t)+" s · Drag to look · F for "+(a.exterior?"window":"exterior")+" view");
      if(t>=56)endTour(false,"Back at the station");
    }else if(a.id==="wheel"){
      say("Ferris wheel · Drag or use arrows · F for "+(a.exterior?"seat":"exterior")+" view");
    }else if(a.id==="forge"){
      const heat=Math.round(50-50*Math.cos(t*(2.6+.43*a.index)));
      a.prompt="Strike · "+heat+"%";
      say("Steel · Strike at 80–95% · "+a.index+"/3 · "+a.lives+" chances");
      if(press){
        fx.roar=heat/8;fx.roarUntil=performance.now()+680;sfx("furnace",28);
        if(heat>=80&&heat<=95){hit();if(a.index===3)endTour(true)}else fault();
      }
      if(Math.hypot(p.x-10,p.z+14)>6)endTour();
    }else if(a.id==="bells"){
      const keys=["A","W","D"],beat=Math.floor(t/.82);
      const dir=input.r+input.stickX;
      const n=dir<-.32?0:dir>.32?2:input.f-input.stickY>.32?1:-1;
      if(beat<a.pattern.length){
        if(beat>=a.pulse){a.pulse++;fx.bell=1;sfx("bell",18+13*a.pattern[beat])}
        say("Remember the chimes   "+a.pattern.slice(0,beat+1).map(k=>keys[k]).join("   "));
      }else{
        say("Repeat with A / W / D or stick · "+a.index+"/"+a.pattern.length);
        if(n>=0&&!a.held){
          fx.bell=1;
          if(a.pattern[a.index]===n){hit();if(a.index===a.pattern.length)endTour(true)}else fault();
        }
      }
      a.held=n>=0;
    }else if(a.id==="lights"){
      const x=Math.sin(t*(1+a.index*.27))*2.5,y=1.7+Math.cos(t*1.93)*.69;
      const goal=a.festive?8:5;
      lantern.current.position.set(x,y,21);
      lantern.current.rotation.set(0,t*.52,Math.sin(t*3)*.12);
      live.markers.set("tour",{x,z:21,kind:"waypoint"});
      a.target.set(x,y,21);
      if(!live.targets.has("lantern"))live.targets.set("lantern",{pos:a.target,r:.91,hit:()=>{
        if(a.id!=="lights")return;
        hit();if(a.index===goal)endTour(true);
      }});
      const screen=a.aim.copy(a.target).project(camera);
      const aim=screen.z>1?"Turn around":screen.x<-.88?"Look left":screen.x>.88?"Look right":Math.abs(screen.y)>.88?(screen.y>0?"Look up":"Look down"):"Aim at the lantern";
      say(aim+" · "+(matchMedia("(pointer:coarse)").matches?"Throw":"F to throw")+" · "+a.index+"/"+goal+" · "+Math.ceil(35-t)+"s");
      if(t>35)endTour(false,"Lanterns out");
    }else{
      const [x,z]=a.points[a.index];
      const d=Math.hypot(p.x-x,p.z-z);
      if(a.id==="lens"){
        a.aim.set(x,[7.18,10.4,10][a.index],z).project(camera);
        const name=["exchange clock","forge chimney","giant tree"][a.index];
        const {x:u,y:v,z:depth}=a.aim;
        const visible=depth<1&&depth>0;
        const ok=visible&&Math.abs(u)<.32&&Math.abs(v)<.34;
        const hint=!visible?"Turn around":Math.abs(u)>.32?(u>0?"Pan right":"Pan left"):v>0?"Tilt up":"Tilt down";
        say("Frame the "+name+" · "+a.index+"/3");
        a.prompt=ok?"Take photo":hint+" · "+name;
        if(press&&ok){hit();if(a.index===3)endTour(true);else setHud({quest:"Photo saved · "+a.index+"/3"})}
        else if(press)setHud({quest:hint+" to frame the "+name});
      }else if(a.id==="cache"){
        say("Lost freight · Signal "+d.toFixed(1)+" m · "+Math.ceil(75-t)+"s");
        if(d<5){box.current.visible=true;box.current.position.set(x,height(x,z)+.21,z)}
        a.prompt=d<2?"Recover dispatch":"Search closer";
        if(press&&d<2)endTour(true);
        else if(t>75)endTour(false,"Dispatch lost");
      }else{
        const limit=a.id==="ice"?30:a.id==="post"?45:34;
        show(x,height(x,z),z);
        if(a.id==="post"){
          box.current.visible=true;
          box.current.position.set(p.x+.43*Math.sin(live.playerYaw),p.y+1,p.z+.43*Math.cos(live.playerYaw));
          box.current.rotation.y=live.playerYaw;
        }
        say((a.id==="ice"?"Ice slalom":a.id==="post"?"Express courier":"Reindeer trail")+" · "+a.index+"/"+a.points.length+" · "+Math.ceil(limit-t)+"s · "+Math.ceil(d)+" m");
        if(d<(a.id==="ice"?1.48:2.18)){hit();if(a.index===a.points.length)endTour(true)}
        else if(t>limit)endTour(false,"Time’s up");
      }
    }
  });
  return <>
    <group ref={lantern} visible={false}>
      <mesh><cylinderGeometry args={[.32,.27,.73,8]}/><meshBasicMaterial color={[5,2,.32]} toneMapped={false}/></mesh>
      <mesh position-y={.47}><cylinderGeometry args={[.1,.48,.26,8]}/><meshStandardMaterial color="#a54218" metalness={.5}/></mesh>
      <mesh position-y={-.4}><cylinderGeometry args={[.4,.32,.12,8]}/><meshStandardMaterial color="#874216"/></mesh>
      {[0,1,2,3].map(i=><mesh key={i} position={[.32*Math.sin(i*Math.PI/2),0,.32*Math.cos(i*Math.PI/2)]}><cylinderGeometry args={[.026,.026,.76,6]}/><meshStandardMaterial color="#392218"/></mesh>)}
      <mesh position-y={.74}><torusGeometry args={[.16,.027,6,24]}/><meshStandardMaterial color="#e3a85b"/></mesh>
      <mesh><sphereGeometry args={[.72,16,10]}/><meshBasicMaterial transparent color="#ffb02d" opacity={.15} depthWrite={false} blending={T.AdditiveBlending}/></mesh>
    </group>
    <group ref={marker} visible={false}>
      <mesh position-y={.13} rotation-x={-Math.PI/2}><torusGeometry args={[.84,.037,5,32]}/><meshBasicMaterial color={[.22,2.4,3]}/></mesh>
      <mesh position-y={1} rotation-z={.78}><octahedronGeometry args={[.27]}/><meshBasicMaterial color={[.4,2.8,4]}/></mesh>
      <mesh position-y={3.5}><cylinderGeometry args={[.02,.34,7,12,1,true]}/><meshBasicMaterial color="#65edff" transparent opacity={.19} depthWrite={false} blending={T.AdditiveBlending}/></mesh>
    </group>
    <group visible={false} ref={box} scale={.65}><primitive object={gift}/></group>
    {mode==="stag"&&<Mount/>}<Flight on={mode==="flight"}/>
  </>;
}
