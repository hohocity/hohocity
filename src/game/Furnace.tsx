import {LightCue} from "./LocalLights";
import { useFrame } from "@react-three/fiber";
import { CuboidCollider, RigidBody } from "@react-three/rapier";
import { useMemo, useRef } from "react";
import * as T from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { ANCHOR, rng } from "./world";
import { pbr } from "./assets";
import { fx, useProp } from "./Town3";
import { Actor, type ActorApi } from "./Actor";
import { sfx } from "./audio";
import { live } from "./state";
import { director } from "./director";

const V = (x=0,y=0,z=0) => new T.Vector3(x,y,z);
const mouth = ANCHOR("furnace_mouth")!;
export const forgeYaw = mouth.yaw!;
const base = V(mouth.p[0], ANCHOR("cart_end")!.p[1], mouth.p[2]);
const up = V(0,1,0);
const world = (x:number,y:number,z:number) => V(x,y,z).applyAxisAngle(up,forgeYaw).add(base);
export const forgeView = world(0,1.32,1.65);
const iron = new T.MeshStandardMaterial({color:0x343238, roughness:0.54,metalness:0.7});
const brass = new T.MeshStandardMaterial({color:0xc88a48,roughness:0.33,metalness:0.8});
const bullion = new T.MeshStandardMaterial({color:0xeba735,metalness:.73,roughness:.27,emissive:0x5a2603});
const coke = new T.MeshStandardMaterial({color:0x201d21,roughness:0.86});
const lump = new T.DodecahedronGeometry(1,0);
const cube = new T.BoxGeometry();
const smooth = T.MathUtils.smoothstep;

function masonry(){
  const bricks:T.BufferGeometry[]=[];
  const add=(x:number,y:number,z:number,w:number,h:number,d:number,a=0)=>{
    const g=new T.BoxGeometry(w,h,d).rotateZ(a).translate(x,y,z);
    bricks.push(g);
  };
  for(const side of [-1,1]){
    for(let i=0;i<5;i++)add(side*1.24,0.12+i*0.26,0.29,0.56,0.259,0.84);
  }
  for(let i=0;i<17;i++){
    const a=(i+0.5)*Math.PI/17;
    const b=new T.BoxGeometry(1,1,1);
    const pos=b.attributes.position;
    for(let j=0;j<pos.count;j++){
      const r=1.235+pos.getY(j)*0.55;
      const t=a-pos.getX(j)*0.184;
      pos.setXYZ(j,r*Math.cos(t),1.29+r*Math.sin(t),0.31+pos.getZ(j)*(i===8?1.06:0.87));
    }
    b.computeVertexNormals(); bricks.push(b);
  }
  add(0,0.12,0.32,1.94,0.24,0.9);
  const result=mergeGeometries(bricks);
  bricks.forEach(g=>g.dispose());
  return result;
}

// Rising bands of turbulent gas inside the arch. A second layer of embers
// crosses the sill, so the moving fire reads from either side of the track.
const fire = `
varying vec2 v; uniform float time,heat;
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float noise(vec2 p){
 vec2 i=floor(p),u=fract(p);u=u*u*(3.-2.*u);
 return mix(mix(hash(i),hash(i+vec2(1,0)),u.x),mix(hash(i+vec2(0,1)),hash(i+1.),u.x),u.y);
}
void main(){
 vec2 p=vec2(v.x*7.,v.y*3.-time*2.5);
 p.x+=.8*noise(p*.75)+.17*sin(p.y*3.);
 float f=.55*noise(p)+.28*noise(2.2*p)+.17*noise(4.5*p);
 float x=abs(v.x*2.-1.);
 float h=(f+.34+.25*heat-v.y*1.34-x*x*.28);
 vec3 col=mix(vec3(.024,.006,.003),vec3(1.4,.075,.002),smoothstep(-.23,.15,h));
 col+=vec3(3.,.65,.023)*smoothstep(.09,.38,h)+vec3(4.,3.,.65)*smoothstep(.36,.72,h);
 gl_FragColor=vec4(col*vec3(.46,.25,.13),1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;

function Coal({n,width,depth}:{n:number;width:number;depth:number}) {
  const rocks=useMemo(()=>{
    const random=rng(n), m=new T.InstancedMesh(lump,coke,n), d=new T.Object3D();
    for(let i=0;i<n;i++){
      const x=random()-.5,z=random()-.5,r=.07+random()*.073;
      d.position.set(x*width, .035+(.5-Math.max(Math.abs(x),Math.abs(z)))*width*.38*random(),z*depth);
      d.rotation.set(random()*6,random()*6,random()*6);d.scale.set(r,r*.85,r);
      d.updateMatrix();m.setMatrixAt(i,d.matrix);
    }
    return m;
  },[n,width,depth]);
  return <primitive object={rocks}/>;
}

export function Furnace(){
  const arch=useMemo(masonry,[]);
  const brick=useMemo(()=>pbr("brick",1),[]);
  const light=useRef<T.PointLight>(null!);
  const gas=useRef<T.InstancedMesh>(null!);
  const hearth=useRef<T.ShaderMaterial>(null!);
  const sparks=useRef<T.InstancedMesh>(null!);
  const uniforms=useMemo(()=>({time:{value:0},heat:{value:0}}),[]);
  const dummy=useMemo(()=>new T.Object3D(),[]);
  useFrame(({clock,camera})=>{
    const t=clock.elapsedTime, heat=(fx.fire-2)/12;
    hearth.current.uniforms.time.value=t;
    hearth.current.uniforms.heat.value=heat;
    light.current.intensity=(13+heat*56)*(1+.1*Math.sin(t*18)+.05*Math.sin(t*31));
    if(camera.position.distanceToSquared(base)>2500)return;
    // Three rows of rolling fire. The hot cores curl out over the coke,
    // break away from the sill and fade as each pocket of gas burns out.
    for(let i=0;i<32;i++){
      const phase=(i*.618+t*(.73+.25*Math.sin(i*9)))%1;
      const x=.745*Math.sin(i*42),wave=Math.sin(i*17+7*t);
      const h=(.71+heat*.64+.22*wave+.32*Math.sin(i*74))*(1-x*x*.55);
      const w=(.16+.06*Math.cos(i*54))*(1-phase*.86);
      dummy.position.set(x+wave*.095,.39+h*(.38+phase*.84),.48+.31*Math.sin(i*67)+phase*.18);
      dummy.rotation.set(.11*Math.sin(i+6*t),i,.26*Math.sin(5*t+i));
      dummy.scale.set(w,h*(.85-phase*.59),w*.84);
      dummy.updateMatrix();gas.current.setMatrixAt(i,dummy.matrix);
    }
    gas.current.instanceMatrix.needsUpdate=true;
    const m=sparks.current;m.count=Math.min(100,32+Math.round(60*heat));
    for(let i=0;i<m.count;i++){
      const a=(t*(.55+.23*Math.sin(i*9))+i*.617)%1;
      dummy.position.set(.76*Math.sin(i*91)+Math.sin(8*a+i)*a*.22,.34+a*(1.6+heat*2.7),.75+a*(.94+.39*Math.cos(i)));
      dummy.scale.set(.009,.034,.009).multiplyScalar((1-a)*(1+heat));
      dummy.updateMatrix();m.setMatrixAt(i,dummy.matrix);
    }
    m.instanceMatrix.needsUpdate=true;
  });
  return <group position={base} rotation-y={forgeYaw}>
    <RigidBody type="fixed" colliders={false}><CuboidCollider args={[1.57,1.4,.67]} position={[0,1.3,.14]}/></RigidBody>
    <mesh position={[0,1.3,-.205]} geometry={cube} scale={[3.24,2.81,.34]}>
      <meshStandardMaterial map={brick.map} normalMap={brick.normalMap} color="#54453c"/>
    </mesh>
    <mesh geometry={cube} material={iron} scale={[3.37,.17,.61]} position={[0,2.75,-.08]}/>
    <mesh geometry={arch}><meshStandardMaterial map={brick.map} normalMap={brick.normalMap} color="#a87c65" roughness={.91}/></mesh>
    <mesh position={[0,1.17,.04]}><planeGeometry args={[2.04,2.1]}/><shaderMaterial ref={hearth} uniforms={uniforms} fragmentShader={fire}
      vertexShader="varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}"/></mesh>
    <mesh material={iron} position={[0,1.29,.74]}><torusGeometry args={[.96,.072,8,48,Math.PI]}/></mesh>
    {[-1,1].map(s=><group key={s}>
      <mesh material={iron} geometry={cube} position={[s*.96,.74,.74]} scale={[.14,1.17,.14]}/>
      {[.22,1.24].map(y=><mesh key={y} material={iron} geometry={cube} position={[1.24*s,y,.748]} scale={[.68,.14,.1]}/>)}
      {[.22,1.24].map(y=><mesh key={y} material={brass} geometry={lump} position={[1.39*s,y,.8]} scale={.058}/>)}
    </group>)}
    <mesh material={iron} geometry={cube} position={[0,.28,.77]} scale={[2,.09,.15]}/>
    <group position={[0,.27,.44]}><Coal n={58} width={1.66} depth={.44}/></group>
    <instancedMesh ref={gas} args={[undefined,undefined,32]} frustumCulled={false} renderOrder={3}>
      <sphereGeometry args={[1,9,10]}/>
      <shaderMaterial transparent depthWrite={false} blending={T.AdditiveBlending}
        vertexShader={`varying float f,edge; void main(){
        vec3 p=position;f=p.y*.5+.5;
        p.xz*=(1.24-f);p.x+=.26*sin(7.*f+instanceMatrix[3].x*14.)*f;
        edge=abs((normalMatrix*mat3(instanceMatrix)*normal).z);
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(p,1.);}`}
        fragmentShader={`varying float f,edge;void main(){
        vec3 fire=mix(vec3(1.,.85,.29),vec3(1.,.15,.012),smoothstep(.18,.76,f));
        gl_FragColor=vec4(fire,clamp(edge*5.,.09,.72)*(1.-smoothstep(.52,1.,f)));
        }`}/>
    </instancedMesh>
    <instancedMesh args={[cube,undefined,100]} ref={sparks} frustumCulled={false}><meshBasicMaterial color={[6,1.65,.13]} toneMapped={false}/></instancedMesh>
    <LightCue ref={light} color="#ff8335" distance={7} decay={1.65} position={[0,1.05,1.28]}/>
  </group>;
}

function ignite(tier:number){
  fx.roar=3+tier*3;fx.roarUntil=performance.now()+850;
  sfx("furnace",base.distanceTo(live.player));
}
type SceneProps={start:number;tier:number;onDone:()=>void};
export function CoalCart({start,tier,onDone,id}:SceneProps & {id:number}){
  const cart=useProp("cart"), track=useRef<T.Group>(null!), tip=useRef<T.Group>(null!), load=useRef<T.Group>(null!);
  const elf=useRef<ActorApi>(null);
  const fired=useRef(false), loaded=useRef(false), rail=useRef(0);
  useFrame(()=>{
    const t=(performance.now()-start)/1000;
    const z=9.4-7.81*smooth(t,1.14,4.65);
    const fill=smooth(t,.19,1.13);
    if(fill>.9&&!loaded.current){loaded.current=true;sfx("land",26);}
    const joint=Math.floor((9.4-z)/1.48);
    if(joint>rail.current){rail.current=joint;sfx("land",61);}
    const marker=world(0,0,z);
    live.markers.set("cart"+id,{x:marker.x,z:marker.z,kind:"burn"});
    track.current.position.z=z;
    tip.current.rotation.x=-(smooth(t,4.5,5.24)-smooth(t,5.63,6.36))*1.04;
    const u=smooth(t,4.86,5.48);
    load.current.position.set(0,1.04+.38*Math.sin(Math.PI*u),-1.24*u);
    load.current.scale.setScalar(.46+.54*fill);
    load.current.position.y+=Math.sin(fill*Math.PI)*.68;
    load.current.position.z+=(1-fill)*.77;
    load.current.position.applyAxisAngle(V(1,0,0),tip.current.rotation.x*.42);
    load.current.visible=u<1;
    elf.current?.play(t<1.07?"PickUp_Table":t<4.55?"Push_Loop":"Yes",.2);
    if(!fired.current&&u>.85){fired.current=true;ignite(tier)}
    if(director.shot?.follow===id){
      const frame=smooth(t,1.1,3.55);
      director.shot.target.copy(world(0,1.16,z*(1-.26*frame)));
      director.shot.dist=8.45-frame*1.15;
    }
    if(t>=6.5){live.markers.delete("cart"+id);onDone();}
  });
  return <group position={base} rotation-y={forgeYaw}>
    <group ref={track}>
      <group ref={tip} position={[0,0,-.67]}><primitive object={cart} position={[0,0,.67]}/></group>
      <group ref={load} position={[0,1.04,0]}><Coal n={56} width={.85} depth={1.12}/></group>
      <group rotation-y={Math.PI} position={[0,-.025,1.16]}><Actor ref={elf} name="elf" initial="Push_Loop"/></group>
    </group>
  </group>;
}


// Solve the elbow in the plane of the shoulder, tool grip and outward pole.
// All joint directions are measured in world space, then applied in parent space.
export function grip(root:T.Object3D,side:"l"|"r",goal:T.Vector3,pole:T.Vector3){
  const arm=root.getObjectByName("upperarm_"+side)!;
  const fore=root.getObjectByName("lowerarm_"+side)!;
  const hand=root.getObjectByName("hand_"+side)!;
  const p=arm.getWorldPosition(V()), q=fore.getWorldPosition(V()), end=hand.getWorldPosition(V());
  const a=p.distanceTo(q),b=q.distanceTo(end),dir=goal.clone().sub(p);
  const d=T.MathUtils.clamp(dir.length(),Math.abs(a-b)+.001,a+b-.001);
  dir.normalize();
  const x=(d*d+a*a-b*b)/(2*d);
  pole.addScaledVector(dir,-pole.dot(dir)).normalize();
  const elbow=p.clone().addScaledVector(dir,x).addScaledVector(pole,Math.sqrt(Math.max(0,a*a-x*x)));
  function turn(joint:T.Object3D,child:T.Object3D,to:T.Vector3){
    const start=joint.getWorldPosition(V()), from=child.getWorldPosition(V()).sub(start).normalize();
    const delta=new T.Quaternion().setFromUnitVectors(from,to.clone().sub(start).normalize());
    const local=joint.parent!.getWorldQuaternion(new T.Quaternion()).invert();
    joint.quaternion.copy(local.multiply(delta).multiply(joint.getWorldQuaternion(new T.Quaternion())));
  }
  turn(arm,fore,elbow);turn(fore,hand,goal);
}

export function SantaShovel({start,tier,onDone}:SceneProps){
  const shovel=useRef<T.Group>(null!), cargo=useRef<T.Group>(null!);
  const fired=useRef(-1), release=useRef(V());
  const pose=(root:T.Group)=>{
    const t=(performance.now()-start)/1000;
    const cycle=Math.floor(t/2.15), u=t-cycle*2.15;
    const dip=smooth(u,0,.65)-smooth(u,.78,1.27);
    const lift=smooth(u,.83,1.3)-smooth(u,1.42,2.12);
    const s=shovel.current;if(!s)return;
    s.position.set(.14,1.054-.14*dip+.14*lift,.21);
    s.rotation.set(.49+.26*dip-.7*lift,-.45+.37*lift,0,"YXZ");
    const spine=root.getObjectByName("spine_01")!;
    // Start each stroke from the clip pose, even when the mixer is throttled.
    const rest=spine.userData.shovelRest??=spine.quaternion.clone();
    spine.quaternion.copy(rest).multiply(new T.Quaternion().setFromAxisAngle(V(1,0,0),dip*.48-lift*.08));
    grip(root,"l",s.localToWorld(V(0,.016,.04)),V(1,-1,-1).applyAxisAngle(up,forgeYaw+Math.PI));
    grip(root,"r",s.localToWorld(V(0,.016,.35)),V(-1,-1,-1).applyAxisAngle(up,forgeYaw+Math.PI));
    cargo.current.visible=u>.57&&u<1.8;
    if(u<=1.29) release.current.copy(s.localToWorld(V(0,.09,1.07)));
    const flight=smooth(u,1.29,1.8);
    cargo.current.position.copy(release.current).lerp(world(0,.75,.13),flight);
    cargo.current.position.y+=1.9*flight*(1-flight);
    cargo.current.rotation.x=flight*5;
    if(u>=1.76&&cycle>fired.current){fired.current=cycle;ignite(tier)}
  };
  useFrame(()=>{if(performance.now()-start>6450)onDone()});
  return <>
    <group position={base} rotation-y={forgeYaw}>
      <group position={[-.47,-.028,2.74]} rotation-y={Math.PI}>
        <Actor name="santa" pose={pose}/>
        <group ref={shovel}>
          <mesh position={[0,0,.48]} rotation-x={Math.PI/2}><cylinderGeometry args={[.024,.031,1.1,10]}/><meshStandardMaterial color="#a26739"/></mesh>
          <mesh material={brass} geometry={cube} scale={[.22,.042,.055]}/>
          <mesh material={iron} geometry={cube} position={[0,0,1.055]} scale={[.35,.038,.43]}/>
          {[-1,1].map(k=><mesh key={k} material={iron} geometry={cube} position={[.17*k,.038,1.04]} scale={[.025,.08,.4]}/>)}
        </group>
        <group position={[-.21,.03,.91]}>
          {Array.from({length:12},(_,i)=><mesh key={i} geometry={cube} material={bullion} scale={[.2,.072,.125]} position={[(i%3-1)*.21, .04+Math.floor(i/6)*.079, (i%2)*.15]} rotation-y={i*.03}/>)}
        </group>
      </group>
    </group>
    <group ref={cargo}>
      {[-1,0,1].map(i=><mesh key={i} geometry={cube} material={bullion} scale={[.19,.068,.116]} position={[0,i*.069,0]} rotation-y={i*.55}/>)}
    </group>
  </>;
}
