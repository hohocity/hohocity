import {CuboidCollider,CylinderCollider,RigidBody} from "@react-three/rapier";
import {LightCue} from "./LocalLights";
import { useGLTF } from "./gltf";
import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as T from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { ANCHOR, STALLS } from "./world";
import { clock } from "./sky";

function cable(points:T.Vector3[], radius=.014){
  return new T.TubeGeometry(new T.CatmullRomCurve3(points),points.length*2,radius,5,false);
}

export function Garlands(){
  const mesh=useMemo(()=>{
    const pieces:T.BufferGeometry[]=[];
    for(let i=0;i<5;i++){
      const z=18+i*4.5;
      pieces.push(cable(Array.from({length:14},(_,k)=>{
        const u=k/13;
        return new T.Vector3(-5+u*10,4.2-Math.sin(u*Math.PI)*.7,z+1.2*u);
      })));
      for(const s of [-1,1]){
        const pz=z+(s>0?1.2:0);
        pieces.push(new T.CylinderGeometry(.034,.049,4.25,8).translate(5*s,2.125,pz));
      }
    }
    for(const stall of STALLS){
      const side=Math.sign(stall.x);
      pieces.push(cable(Array.from({length:12},(_,k)=>new T.Vector3(side*4.18,2.05-.12*Math.sin(k/11*Math.PI),stall.z+side*(k*2.8/11-1.4)))));
      for(const s of [-1,1]){
        pieces.push(new T.BoxGeometry(.065,.69,.055).translate(side*4.18,2.07,stall.z+s*1.4));
        pieces.push(new T.BoxGeometry(.09,.7,.065).translate(side*4.21,2.7,stall.z+s*.82));
      }
    }
    const geometry=mergeGeometries(pieces);pieces.forEach(p=>p.dispose());
    return geometry;
  },[]);
  return <mesh geometry={mesh}><meshStandardMaterial color="#302821" roughness={.73}/></mesh>;
}

export function useLantern(){
  const {scene}=useGLTF("/game/wooden_lantern_01.glb");
  return useMemo(()=>{
    const lantern=scene.clone(true);
    lantern.traverse(o=>{
      if(!(o instanceof T.Mesh)||!o.material.name.includes("glass"))return;
      o.material=new T.MeshBasicMaterial({color:new T.Color(3,1.18,.27)});
    });
    return lantern;
  },[scene]);
}

export function Market(){
  const barrel=useGLTF("/game/wine_barrel_01.glb").scene;
  const crate=useGLTF("/game/wooden_crate_01.glb").scene;
  const bucket=useGLTF("/game/wooden_bucket_01.glb").scene;
  const lantern=useLantern();
  const group=useMemo(()=>{
    const g=new T.Group();
    const batches=new Map<T.Mesh,T.Matrix4[]>();
    const transform=new T.Object3D();
    for(const stall of STALLS){
      const side=Math.sign(stall.x);
      const place=(asset:T.Object3D,x:number,y:number,z:number,angle:number,scale=1)=>{
        transform.position.set(x*side,y,stall.z+z);transform.rotation.y=angle;transform.scale.setScalar(scale);
        transform.updateMatrix();
        asset.updateMatrixWorld(true);
        asset.traverse(m=>{
          if(!(m instanceof T.Mesh))return;
          if(!batches.has(m))batches.set(m,[]);
          batches.get(m)!.push(transform.matrix.clone().multiply(m.matrixWorld));
        });
      };
      place(barrel,4.29,.025,1.83,side*.65,1.2);
      place(lantern,4.29,1.04,1.83,side*.15,1.28);
      place(crate,4.24,.06,-1.7,side*.35,1.18);
      place(bucket,3.91,.065,-1.13,side*.54);
    }
    for(const [m,matrices] of batches){
      const instances=new T.InstancedMesh(m.geometry,m.material,matrices.length);
      matrices.forEach((mat,i)=>instances.setMatrixAt(i,mat));
      instances.castShadow=instances.receiveShadow=true;
      g.add(instances);
    }
    return g;
  },[barrel,crate,bucket,lantern]);
  const lights=useRef<T.Group>(null!);
  useFrame(()=>{for(const l of lights.current.children)(l as T.PointLight).intensity=3+clock.night*15;});
  return <>
    <primitive object={group}/>
    <RigidBody type="fixed" colliders={false}>
      {STALLS.flatMap(({x,z},i)=>[
        <CylinderCollider key={"barrel"+i} args={[.52,.37]} position={[Math.sign(x)*4.29,.535,z+1.83]}/>,
        <CuboidCollider key={"crate"+i} args={[.34,.34,.32]} position={[Math.sign(x)*4.24,.37,z-1.7]} rotation={[0,Math.sign(x)*.35,0]}/>
      ])}
    </RigidBody>
    <group ref={lights}>
      {[-1,1].map(side=><LightCue key={side} color="#ffba71" position={[3.55*side,1.62,21.8]} distance={7} decay={1.55}/>)}
    </group>
    <Plume anchor="cocoa_steam" scale={.3}/>
    <Plume anchor="furnace_smoke" scale={1.6}/>
  </>;
}

function Plume({anchor,scale}:{anchor:string;scale:number}){
  const cloud=useMemo(()=>{
    const g=new T.BufferGeometry();
    g.setAttribute("position",new T.BufferAttribute(new Float32Array(48*3),3));
    return g;
  },[]);
  const uniforms=useMemo(()=>({time:{value:0},size:{value:1}}),[]);
  useFrame(s=>{uniforms.time.value=s.clock.elapsedTime;uniforms.size.value=s.size.height*s.gl.getPixelRatio();});
  return <points position={ANCHOR(anchor)!.p} scale={scale} geometry={cloud} frustumCulled={false}>
    <shaderMaterial transparent depthWrite={false} uniforms={uniforms}
      vertexShader={`uniform float time,size;varying float alpha;
        void main(){
          float id=float(gl_VertexID),u=fract(time*.24+id*.618);
          vec3 p=vec3(u*u*1.8+sin(id*15.+u*4.)*u*.33,u*3.,cos(id*9.+u*6.)*.29*u);
          vec4 view=modelViewMatrix*vec4(p,1.);
          gl_Position=projectionMatrix*view;
          gl_PointSize=clamp(size*length(modelMatrix[0].xyz)*(.39+u*1.2)/max(.1,-view.z),1.,170.);
          alpha=.085*(1.-u)*smoothstep(0.,.12,u);
        }`}
      fragmentShader={`varying float alpha;void main(){
        float r=length(gl_PointCoord-.5);gl_FragColor=vec4(.76,.81,.89,alpha*(1.-smoothstep(.07,.5,r)));
      }`}/>
  </points>;
}
