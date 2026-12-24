import {useEffect,useMemo,useRef} from "react";
import {useFrame} from "@react-three/fiber";
import {useGLTF} from "./gltf";
import {RigidBody,CuboidCollider} from "@react-three/rapier";
import * as T from "three";
import {Batch,finish} from "./RailSquare";
import {Actor,type ActorApi} from "./Actor";
import {LightCue} from "./LocalLights";
import {openMarket} from "./Shop";
import {hall,live,hud} from "./state";
import {sfx} from "./audio";
import {six} from "../router";

const brass=0xe7b360,pine=0x12504a,wood=0x5c3024,ink=0x142434,red=0xa62634;
const sides=[-1,1],cylinder=new T.CylinderGeometry(1,1,1,32);
function architecture(){
  const b=new Batch();
  b.block(ink,0,-.15,0,21,.28,19);
  b.block(wood,0,8.15,0,21,.3,19);
  for(let x=-10;x<10;x++)for(let z=-9;z<9;z++)b.block((x+z)%2?0x5b605d:0x344048,x+.5,-.01,z+.5,.984,.02,.984);
  b.block(red,0,.012,3.6,4.4,.018,10.6);
  for(const s of sides){
    for(const x of [1.91,2.04])b.block(brass,s*x,.026,3.6,.045,.008,10.6);
    b.block(pine,0,4,s*9.1,20,8,.25);
    b.block(pine,s*10,4,0,.25,8,18);
    for(const y of [.22,1.24,6.61,7.43,7.74]){
      b.block(brass,s*9.79,y,0,.18,.09,18);
      b.block(brass,0,y,s*8.93,20,.09,.18);
    }
    for(let i=-2;i<=2;i++){
      const z=i*3.5;
      b.block(0x416277,s*9.77,3.95,z,.1,4.82,2.81,0,1.62);
      for(let j=-2;j<=2;j++)b.block(wood,s*9.66,3.92,z+j*.62,.14,4.96,.06);
      for(let j=0;j<5;j++)b.block(wood,s*9.65,2+j*.98,z,.15,.07,2.86);
      const x=s*8.46;
      b.add(cylinder,wood,x,3.86,z,.35,7.72,.35);
      for(const y of [.25,.52,6.41,6.72,7.23])b.add(cylinder,brass,x,y,z,.44,.14,.44);
      b.lamp(x-s*.41,3.1,z,.23);
      b.block(wood,0,7.77,z,20,.51,.38);
      b.block(brass,0,7.46,z,20,.055,.43);
      b.beam(wood,x,5.4,x-s*2.7,7.7,z,.29,.3);
    }
    const x=s*4.52;
    b.block(wood,x,.53,-2.85,4.75,1.06,1.26);
    b.block(0x1c3e39,x,1.08,-2.85,4.94,.15,1.43);
    for(let j=-2;j<=2;j++){
      b.block(pine,x+j*.91,.57,-2.19,.78,.76,.1);
      b.block(brass,x+j*.91,.56,-2.13,.32,.32,.04,.785);
    }
    for(const y of [.13,.94,1.13])b.block(brass,x,y,-2.14,4.82,.063,.08);
    for(const k of sides){
      const u=x+1.96*k;
      b.add(cylinder,brass,u,1.41,-2.83,.06,.52,.06);
      b.add(cylinder,0x3c9b70,u,1.7,-2.83,.29,.23,.29,0,0,1.86);
      b.lamp(u,1.55,-2.83,.127);
      b.block(wood,x+3.19*k,4.42,-8.57,.24,4.4,.36);
    }
    for(let i=0;i<17;i++){
      const t=i*Math.PI/16;
      b.lamp(x+3.08*Math.cos(t),5.39+1.38*Math.sin(t),-8.21,.062);
    }
    b.block(wood,x,4,-8.5,6.55,3.49,.36);
    for(const y of [2.31,5.69])b.block(brass,x,y,-8.28,6.55,.083,.14);
    b.block(wood,s*1.35,1.86,8.85,2.6,3.72,.22);
    b.block(brass,s*.24,1.42,8.67,.08,.69,.12);
    for(const y of [.3,3.48])b.block(brass,s*1.35,y,8.68,2.15,.067,.09);
  }
  for(const [y,r,c] of [[.09,1.8,wood],[.24,1.65,brass],[.44,1.59,pine],[.64,1.62,brass],[.76,1.51,ink]]){
    b.add(cylinder,c,0,y,-2,r,.2,r);
  }
  for(const r of [1.31,1.38])b.ring(brass,0,4.13,-8.5,r,.052);
  for(let i=0;i<12;i++){
    const a=Math.PI*i/6;
    b.block(brass,Math.sin(a)*1.12,4.13+Math.cos(a)*1.12,-8.45,.046,.24,.05,-a,2);
  }
  b.beam(brass,0,4.13,.61,4.67,-8.36,.048);
  b.beam(brass,0,4.13,-.84,4.6,-8.36,.055);
  for(let i=-22;i<=22;i++){
    const x=i*.43,y=7.47-.59*Math.abs(Math.sin(i*Math.PI/11));
    b.block(0x1c5e43,x,y,-5,.65,.26,.29,Math.sin(i)*.32);
    b.lamp(x,y-.17,-4.9,.064);
    if(i%3===0)b.block(red,x,y-.33,-4.94,.19,.19,.19,.785);
  }
  return finish(b);
}
function sign(text:string){
  const c=document.createElement("canvas");c.width=1536;c.height=176;
  const g=c.getContext("2d")!;
  g.fillStyle="#122927";g.fillRect(0,0,c.width,c.height);
  g.strokeStyle="#ca9a51";g.lineWidth=6;g.strokeRect(10,10,c.width-20,c.height-20);
  g.fillStyle="#ffe4a4";g.textAlign="center";g.font="94px Georgia";g.fillText(text,c.width/2,119);
  const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;return t;
}
function Plaque({text,x,y,z,w,reverse=false}:{text:string;x:number;y:number;z:number;w:number;reverse?:boolean}){
  const texture=useMemo(()=>sign(text),[text]);
  useEffect(()=>()=>texture.dispose(),[texture]);
  return <mesh position={[x,y,z]} rotation-y={reverse?Math.PI:0}>
    <planeGeometry args={[w,w*.115]}/><meshBasicMaterial map={texture} color={[2.1,1.85,1.56]}/>
  </mesh>
}
function Board({side,active}:{side:number;active:boolean}){
  const texture=useMemo(()=>{
    const c=document.createElement("canvas");c.width=1024;c.height=512;
    const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;return t;
  },[]);
  useEffect(()=>()=>texture.dispose(),[texture]);
  useEffect(()=>{
    if(!active)return;
    const g=texture.image.getContext("2d") as CanvasRenderingContext2D;
    let index=side<0?3:2,ok=true;
    async function update(){
      const l=six[index];index=(index+2)%6;
      const draw=(data:{price:string;t:number}[])=>{
        if(!ok)return;
        g.fillStyle="#061d22";g.fillRect(0,0,1024,512);
        g.fillStyle="#f6d291";g.font="54px Georgia";g.fillText(l.s+"   /   "+({IMG:"MONTRA",MONTRA:"KNTQ",BLOB:"KNTQ"}[l.s]??"HYPE"),43,78);
        g.fillStyle="#c8ded3";g.font="30px monospace";g.fillText("SEED  "+l.w+"%",786,76);
        g.fillStyle="#274147";
        for(let i=0;i<6;i++)g.fillRect(42,126+i*56,940,2);
        const prices=data.map(t=>Number(t.price)),lo=Math.min(...prices),hi=Math.max(...prices);
        if(prices.length>1){
          g.beginPath();prices.forEach((p,i)=>g.lineTo(42+940*i/(prices.length-1),390-247*(p-lo)/(hi-lo||1)));
          g.strokeStyle="#56e4b6";g.lineWidth=6;g.stroke();
        }
        g.fillStyle="#c8ded3";g.font="30px monospace";g.fillText(data.length?"LAST   "+prices.at(-1)!.toPrecision(6)+"   /   "+new Date(data.at(-1)!.t).toLocaleTimeString():"AWAITING TRADES",44,474);
        texture.needsUpdate=true;
      };
      try{
        const r=await fetch("https://api.montramarkets.xyz/api/tokens/"+l.a+"/trades?limit=60",{signal:AbortSignal.timeout(8000),cache:"no-store"});
        const rows:{price:string;t:number}[]=(await r.json()).trades;
        draw(rows.filter(t=>Number(t.price)>0&&Number.isFinite(Number(t.price))&&t.t<=Date.now()+2000).sort((a,b)=>a.t-b.t));
      }catch{draw([])}
    }
    void update();const id=setInterval(update,12500);return ()=>{ok=false;clearInterval(id)};
  },[texture,side,active]);
  return <mesh position={[side*4.52,4,-8.24]}><planeGeometry args={[6.18,3.09]}/><meshBasicMaterial map={texture} color={[1.32,1.32,1.32]}/></mesh>
}

function Broker({side,active}:{side:number;active:boolean}){
  const ref=useRef<ActorApi>(null),x=side*4.52;
  useEffect(()=>{
    const key="desk"+side;
    live.interactables.set(key,{pos:new T.Vector3(x,.6,198.29),label:side<0?"Trade Santa’s Sack":"Design a composite",r:2.46,act:()=>{
      ref.current?.play("Interact",.16,true);sfx("bell",45);
      openMarket(side<0?null:"Create");
    }});
    return ()=>{live.interactables.delete(key)};
  },[side,x]);
  useFrame(({clock},dt)=>{
    if(!active||!ref.current)return;
    const a=ref.current,t=clock.elapsedTime+side;
    const near=Math.hypot(live.player.x-x,live.player.z-196)<5.7;
    a.root.rotation.y=T.MathUtils.damp(a.root.rotation.y,near?Math.atan2(live.player.x-x,Math.max(1,live.player.z-196)):-side*.36,4,dt);
    if(!hud().menu)a.play(near?"Idle_Talking_Loop":Math.sin(t*.74)>.7?"Interact":"Idle_Loop",.24);
  });
  return <group position={[x,0,-4.06]}>
    <Actor ref={ref} name={side<0?"tailor":"man2"} coat={side<0?"#803239":"#1b6151"}/>
    <LightCue position={[0,2.45,1.2]} color="#ffdab3" intensity={9} distance={6}/>
  </group>
}
function Carousel({active}:{active:boolean}){
  const sack=useGLTF("/game/velvet-sack.glb"),model=useMemo(()=>sack.scene.clone(),[sack]);
  const pivot=useRef<T.Group>(null!),ring=useRef<T.Group>(null!);
  useFrame(({clock})=>{
    if(!active)return;
    const t=clock.elapsedTime,cycle=(performance.now()-live.press)/1000;
    pivot.current.rotation.y=Math.PI+.34*Math.sin(t*.72);
    pivot.current.position.y=1.02+.08*Math.sin(t*1.5);
    ring.current.children.forEach((m,i)=>{
      const a=i*Math.PI/3+t*.38;
      const phase=cycle-i*.38,drop=live.press&&phase>0&&phase<1.84?phase/1.84:0;
      const r=1.97*(1-T.MathUtils.smoothstep(drop,0,.76));
      m.position.set(Math.sin(a)*r,2.32+.23*Math.sin(2*t+i)+Math.sin(drop*3.14)*1.26-drop*.4,Math.cos(a)*r);
      m.scale.setScalar(drop>.8?0:1);m.rotation.y=t;
    });
  });
  return <group position={[0,0,-2]}>
    <group ref={pivot}><primitive object={model} scale={.83}/></group>
    <group ref={ring}>{six.map((l,i)=><group key={l.a}>
      <mesh><boxGeometry args={[.29,.3,.29]}/><meshStandardMaterial color={i%2?"#9d1832":"#24725d"}/></mesh>
      <mesh><boxGeometry args={[.31,.06,.31]}/><meshBasicMaterial color={[2.6,1.38,.4]}/></mesh>
      <mesh><boxGeometry args={[.07,.31,.31]}/><meshBasicMaterial color="#ffc069"/></mesh>
    </group>)}</group>
    <LightCue position={[0,3.65,1.2]} color="#ffe2b1" intensity={14} distance={7}/>
    <LightCue position={[0,2.55,-1.4]} color="#9be8ed" intensity={9} distance={6}/>
  </group>
}
export function ExchangeHall({active}:{active:boolean}){
  const room=useMemo(architecture,[]);
  useEffect(()=>{
    live.interactables.set("hall-exit",{pos:new T.Vector3(0,.9,207.94),r:2.35,label:"Return to the square",act:()=>hall(false)});
    live.interactables.set("assembly",{pos:new T.Vector3(0,.7,200),r:2.75,label:"Pack the six gifts into SACK",act:()=>{
      if(live.press&&performance.now()-live.press<4200)return;
      live.press=performance.now();sfx("factory");
    }});
    return ()=>{live.interactables.delete("hall-exit");live.interactables.delete("assembly")};
  },[]);
  return <group position={[0,0,200]} visible={active}>
    <primitive object={room}/>
    <RigidBody type="fixed" colliders={false}>
      <CuboidCollider args={[10,.18,9]} position={[0,-.18,0]}/>
      {sides.map(s=><group key={s}>
        <CuboidCollider args={[10,4,.22]} position={[0,4,s*8.81]}/>
        <CuboidCollider args={[.26,4,9]} position={[s*9.69,4,0]}/>
        <CuboidCollider args={[2.47,1.1,1.36]} position={[s*4.52,1.1,-3.47]}/>
        {[-7,-3.5,0,3.5,7].map(z=><CuboidCollider key={z} args={[.46,4,.46]} position={[s*8.46,4,z]}/>)}
      </group>)}
      <CuboidCollider args={[1.49,1,1.49]} position={[0,1,-2]}/>
    </RigidBody>
    <Plaque text="S A C K    E X C H A N G E" x={0} y={6.08} z={-5.47} w={8.2}/>
    <Plaque text="S Q U A R E   ·   E X I T" x={0} y={4.22} z={8.43} w={4.7} reverse/>
    {sides.map(s=><group key={s}>
      <Board side={s} active={active}/><Broker side={s} active={active}/>
      <Plaque text={s<0?"T R A D E    S A C K":"C R E A T E"} x={s*4.52} y={.65} z={-2.06} w={4.13}/>
    </group>)}
    <Carousel active={active}/>
  </group>
}
