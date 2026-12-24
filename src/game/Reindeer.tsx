// The reindeer (Quaternius' CC0 horse, rebuilt as a reindeer in blender/reindeer.py): the sleigh team gallops, two
// more graze in the paddock by the stable.
import { useGLTF } from "./gltf";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { clone as skClone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { ANCHOR, height } from "./world";

export function ReindeerModel({ clip = "Run", speed = 1, offset = 0,fit }: { clip?: string; speed?: number; offset?: number;fit?:(animal:THREE.Group)=>void }) {
  const g = useGLTF("/game/chars/reindeer.glb?v=caribou2");
  const model = useMemo(() => {
    const o = skClone(g.scene) as THREE.Group;
    o.traverse(c=>{
      if(!(c instanceof THREE.Mesh))return;
      c.frustumCulled=false; c.castShadow=true;
      if(c.material.name!=="Rangifer"&&c.material.vertexColors){
        c.material.vertexColors=false;c.material.needsUpdate=true;
      }
      if(c.material.name==="Rangifer"&&!c.material.userData.winter){
        const p=c.geometry.attributes.position;
        const color=new THREE.Color(),coat=new Float32Array(p.count*3);
        const blend=(x:number)=>THREE.MathUtils.clamp(x,0,1);
        for(let i=0;i<p.count;i++){
          const x=Math.abs(p.getX(i)),y=p.getY(i),z=p.getZ(i);
          color.setRGB(.145,.067,.031).multiplyScalar(.66+2.2*x+.13*Math.sin(12*z-y*6));
          color.lerp(new THREE.Color(.037,.019,.012),blend((.73-y)*7));
          color.lerp(new THREE.Color(.46,.373,.265),Math.max(
            blend((y-.63)*5)*blend((z-.415)*5.4)*blend((.96-z)*7.2),
            blend((-z-.58)*11)*blend((y-.69)*5),blend((.76-y)*11)*blend(1.54-Math.abs(z)*5)));
          color.lerp(new THREE.Color(.064,.03,.016),blend((z-.85)*9));
          color.lerp(new THREE.Color(.48,.41,.32),blend((.162-y)*46));
          color.lerp(new THREE.Color(.022,.015,.013),blend((.118-y)*84));
          color.multiplyScalar(.93+.12*Math.sin(i*65.23)).toArray(coat,i*3);
        }
        c.geometry.setAttribute("color",new THREE.BufferAttribute(coat,3));
        c.material.vertexColors=true;c.material.userData.winter=true;
        c.material.metalness=0;c.material.roughness=.94;
        c.material.onBeforeCompile=(shader:THREE.WebGLProgramParametersWithUniforms)=>{
          shader.vertexShader="varying vec3 coatPos;\n"+shader.vertexShader.replace("#include <begin_vertex>","#include <begin_vertex>\ncoatPos=position;");
          shader.fragmentShader="varying vec3 coatPos;\n"+shader.fragmentShader.replace("#include <color_fragment>",
            "#include <color_fragment>\nvec2 fur=vec2(coatPos.y+.21*coatPos.z,coatPos.z+.49*coatPos.x);float grain=fract(sin(dot(floor(fur*vec2(800.,195.)),vec2(17.89,71.14)))*3523.34);diffuseColor.rgb*=mix(.71+grain*.58,1.,smoothstep(1.,6.,length(vViewPosition)));");
        };
        c.material.needsUpdate=true;
      }
    });
    return o;
  },[g]);
  const mixer = useMemo(() => new THREE.AnimationMixer(model), [model]);
  useEffect(() => {
    const c = g.animations.find((a) => a.name === clip) ?? g.animations[0];
    const a = mixer.clipAction(c); a.timeScale = speed; a.time = offset * c.duration; a.play();
    return () => { mixer.stopAllAction(); };
  }, [g, mixer, clip, speed, offset]);
  const point=useMemo(()=>new THREE.Vector3(),[]);
  const elapsed=useRef(0);
  useFrame(({camera},dt)=>{
    model.getWorldPosition(point);point.y+=1;
    const dist=point.distanceTo(camera.position);
    if(dist>11){
      point.project(camera);
      const pad=5/dist;
      model.visible=dist<82&&point.z>0&&point.z<1&&Math.abs(point.x)<1+pad*camera.projectionMatrix.elements[0]&&Math.abs(point.y)<1+pad;
    }else model.visible=clip!=="Idle"||dist>.5;
    // The film camera is not the player's. Never in the site.
    if(import.meta.env.DEV&&location.search.includes("shoot"))model.visible=true;
    if(!model.visible)return;
    elapsed.current+=dt;
    if(dist<23||elapsed.current>.041){mixer.update(Math.min(elapsed.current,.1));elapsed.current=0;fit?.(model)}
  });
  return <primitive object={model} />;
}

/** two reindeer in the paddock: one grazing, one ambling round the fence */
import {RigidBody,CuboidCollider,type RapierRigidBody} from "@react-three/rapier";
export function Paddock() {
  const body=useRef<RapierRigidBody>(null);
  const a = ANCHOR("paddock");
  const walker = useMemo(() => new THREE.Group(), []);
  useFrame((st) => {
    if (!a) return;
    const t = st.clock.elapsedTime * 0.25;
    const x = a.p[0] + Math.cos(t) * 3.2, z = a.p[2] + Math.sin(t) * 2.2;
    walker.position.set(x, height(x, z), z);
    walker.rotation.y = Math.atan2(-Math.sin(t) * 3.2, Math.cos(t) * 2.2);
    body.current?.setNextKinematicTranslation(walker.position);
    body.current?.setNextKinematicRotation(walker.quaternion);
  });
  if (!a) return null;
  return (
    <>
      <RigidBody type="fixed" colliders={false}><CuboidCollider args={[.39,.91,.92]} position={[a.p[0]+1,height(a.p[0]+1,a.p[2]-.5)+.91,a.p[2]-.5]} rotation={[0,2.2,0]}/></RigidBody>
      <RigidBody ref={body} type="kinematicPosition" colliders={false} position={[a.p[0]+3.2,a.p[1],a.p[2]]}><CuboidCollider args={[.39,.91,.92]} position={[0,.91,0]}/></RigidBody>
      <group position={[a.p[0] + 1, height(a.p[0] + 1, a.p[2] - 0.5), a.p[2] - 0.5]} rotation={[0, 2.2, 0]}><ReindeerModel clip="Idle" offset={0.3} /></group>
      <primitive object={walker}><ReindeerModel clip="WalkSlow" /></primitive>
    </>
  );
}
