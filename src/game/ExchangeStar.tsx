// The one place every visitor should find. A shaft of gold light stands over the SACK Exchange and can be seen from
// anywhere in town (the Christmas tree already owns the star), and a sign at the door says what happens there.
// The light steps back as you walk up.
import {useMemo,useRef} from "react";
import {useFrame} from "@react-three/fiber";
import * as T from "three";
import {ANCHOR} from "./world";
import {live} from "./state";
import {clock} from "./sky";

function sign(){
  const c=document.createElement("canvas");c.width=512;c.height=232;
  const g=c.getContext("2d")!;
  g.fillStyle="#f4cf88";g.beginPath();g.roundRect(6,6,500,176,30);g.fill();
  g.beginPath();g.moveTo(226,180);g.lineTo(286,180);g.lineTo(256,224);g.fill();
  g.strokeStyle="#132a2c";g.lineWidth=5;g.beginPath();g.roundRect(17,17,478,154,22);g.stroke();
  g.fillStyle="#132a2c";g.textAlign="center";g.textBaseline="middle";
  g.font="bold 71px Georgia";g.fillText("Trade here",256,80);
  g.font="600 27px Arial";g.fillText("Buy  ·  Sell  ·  Create",256,136);
  const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;return map;
}
export function ExchangeStar(){
  const depot=ANCHOR("depot"),map=useMemo(sign,[]);
  const light=useMemo(()=>({power:{value:0},tick:{value:0}}),[]);
  const beam=useRef<T.ShaderMaterial>(null!),spin=useRef<T.Mesh>(null!),pin=useRef<T.Sprite>(null!);
  useFrame(({clock:time,camera},dt)=>{
    const t=time.elapsedTime,far=Math.hypot(live.player.x-depot.p[0],live.player.z-depot.p[2]);
    spin.current.rotation.y=t*.55;
    // Clear of the building at the door, bright from the far side of town. Softer by day.
    const want=T.MathUtils.smoothstep(far,9,34)*(1-.55*clock.day);
    const {power,tick}=beam.current.uniforms;
    power.value=T.MathUtils.damp(power.value,want,2.5,dt);tick.value=t;
    const reach=Math.hypot(camera.position.x-depot.p[0],camera.position.z-depot.p[2]);
    const s=T.MathUtils.clamp(reach/17,1,2.7);
    pin.current.scale.set(2.05*s,.93*s,1);pin.current.position.y=1.5+.5*s+.06*Math.sin(t*2.1);
    // At the door the prompt takes over.
    pin.current.material.opacity=T.MathUtils.damp(pin.current.material.opacity,far<4.4?0:1,7,dt);
  });
  return <group position={[depot.p[0],0,depot.p[2]]} rotation-y={.32}>
    <mesh ref={spin} position={[0,13.1,-1.78]} scale={[.62,.95,.62]}><octahedronGeometry args={[1,0]}/><meshStandardMaterial color="#f7c96b" emissive="#ffb545" emissiveIntensity={2.1} metalness={.6} roughness={.25} flatShading/></mesh>
    <mesh position={[0,37.6,-1.78]} renderOrder={4}>
      <cylinderGeometry args={[2.3,.34,48,28,1,true]}/>
      <shaderMaterial ref={beam} uniforms={light} transparent depthWrite={false} side={T.DoubleSide} blending={T.AdditiveBlending}
        vertexShader="varying vec2 v;varying float edge;void main(){v=uv;vec4 p=modelViewMatrix*vec4(position,1.);edge=abs(dot(normalize(normalMatrix*normal),normalize(-p.xyz)));gl_Position=projectionMatrix*p;}"
        fragmentShader="varying vec2 v;varying float edge;uniform float power,tick;void main(){float fall=pow(1.-v.y,1.6);float dust=.86+.14*sin(v.y*38.-tick*1.4+sin(v.x*12.566)*2.);gl_FragColor=vec4(vec3(1.,.72,.32)*fall*dust*edge*edge*edge*power*.36,1.);}"/>
    </mesh>
    <sprite ref={pin} position={[0,3,2]} renderOrder={6}><spriteMaterial map={map} transparent depthWrite={false} toneMapped={false}/></sprite>
  </group>;
}
