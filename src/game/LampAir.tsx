import {useFrame} from "@react-three/fiber";
import {useMemo} from "react";
import * as THREE from "three";
import {LAMPS3,height} from "./world";
import {clock} from "./sky";

// Light you can see in the cold air: a halo at every street lamp and a faint cone down to the snow. Two instanced
// quads, additive, no lights added.
// The street lamps of Carnival Row and the top of Market Lane are built in Districts.tsx.
const LAMPS:number[][]=[...LAMPS3,[30,3.5,-3.12],[30,3.5,3.12],[-3.66,3.5,35],[3.66,3.5,35]];
const VERT=(cone:boolean)=>`varying vec2 v;varying float vNear;uniform float uTime;varying float vSeed;
void main(){
  v=uv*2.-1.;vec3 at=instanceMatrix[3].xyz;float drop=instanceMatrix[1][1];vSeed=at.x*3.1+at.z;
  vec3 toEye=cameraPosition-at;vNear=smoothstep(1.4,4.5,length(toEye))*(1.-smoothstep(48.,72.,length(toEye)));
  ${cone?`vec3 side=normalize(vec3(toEye.z,0.,-toEye.x));vec3 p=at+side*position.x*3.3+vec3(0.,(position.y-.5)*drop,0.);`
  :`vec3 f=normalize(toEye),side=normalize(cross(vec3(0.,1.,0.),f));vec3 p=at+f*.35+(side*position.x+cross(f,side)*position.y)*2.9;`}
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}`;
const FRAG=(cone:boolean)=>`varying vec2 v;varying float vNear;varying float vSeed;uniform float uK;uniform float uTime;
void main(){
  ${cone?`float down=.5-.5*v.y;float w=.1+.74*down;float a=smoothstep(w,w*.12,abs(v.x))*pow(1.-down,1.25)*smoothstep(0.,.05,down);
  a*=.82+.18*sin(v.y*5.+uTime*.35+vSeed)*sin(v.x*7.-uTime*.22);vec3 c=vec3(1.,.63,.29)*a*.115;`
  :`float r=length(v);float a=pow(max(0.,1.-r),2.6);vec3 c=vec3(1.,.6,.25)*a*.3+vec3(1.,.8,.52)*pow(max(0.,1.-r*2.6),3.)*.42;`}
  gl_FragColor=vec4(c*uK*vNear,1.);
}`;
export function LampAir(){
  const u=useMemo(()=>({uK:{value:0},uTime:{value:0}}),[]);
  const meshes=useMemo(()=>[false,true].map(cone=>{
    const m=new THREE.InstancedMesh(new THREE.PlaneGeometry(1,1),new THREE.ShaderMaterial({uniforms:u,vertexShader:VERT(cone),fragmentShader:FRAG(cone),
      transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,side:THREE.DoubleSide}),LAMPS.length);
    const M=new THREE.Matrix4();
    LAMPS.forEach(([x,y,z],i)=>{M.makeScale(1,Math.max(1,y-height(x,z)),1).setPosition(x,y-.12,z);m.setMatrixAt(i,M)});
    m.frustumCulled=false;m.renderOrder=6;return m;
  }),[u]);
  useFrame(s=>{
    u.uK.value=THREE.MathUtils.smoothstep(clock.night,.08,.6);u.uTime.value=s.clock.elapsedTime;
    for(const m of meshes)m.visible=u.uK.value>.01;
  });
  return <>{meshes.map((m,i)=><primitive key={i} object={m}/>)}</>;
}
