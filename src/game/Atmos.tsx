// Light and weather: the sky dome, the sun/moon (one directional light whose shadow box follows the player), a
// hemisphere fill, the snowy-town HDRI for reflections by day, fog matched to the horizon, falling snow around the
// camera (heavier with the basket's 24 h volume), and the aurora's colour from the basket's 24 h change.
import { Environment } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { get } from "../data";
import { clock, horizon, skyUniforms, SKY_FS, SKY_VS, updateGlass } from "./sky";
import { live } from "./state";
import {updateAir} from "./air";
import {lean} from "./device";

export function Atmos({ low }: { low: boolean }) {
  const { scene, gl } = useThree();
  const shadowTick=useRef(0);
  const mobile=useMemo(()=>matchMedia("(pointer:coarse)").matches,[]);
  const nightDir=useMemo(()=>new THREE.Vector3(),[]);
  const tint=useMemo(()=>new THREE.Color(),[]);
  const sun = useRef<THREE.DirectionalLight>(null!);
  const hemi = useRef<THREE.HemisphereLight>(null!);
  const skyMat = useMemo(() => new THREE.ShaderMaterial({ vertexShader: SKY_VS, fragmentShader: SKY_FS, uniforms: skyUniforms, side: THREE.BackSide, depthWrite: false }), []);
  const fog = useMemo(() => new THREE.FogExp2(0x9fb0c4, 0.0075), []);
  useEffect(() => { scene.fog = fog; return () => { scene.fog = null; }; }, [scene, fog]);
  useEffect(() => { sun.current.target.position.set(0, 0, 0); scene.add(sun.current.target); }, [scene]);

  useFrame((s) => {
    clock.update();
    const shadow=sun.current.shadow;
    shadow.autoUpdate=!mobile&&!live.constrained;
    if(!shadow.autoUpdate&&(s.clock.elapsedTime>=shadowTick.current||shadowTick.current-s.clock.elapsedTime>.1)){
      shadow.needsUpdate=true;
      shadowTick.current=s.clock.elapsedTime+1/32;
    }
    updateGlass();
    updateAir();
    skyUniforms.uTime.value = s.clock.elapsedTime;
    skyUniforms.uDay.value = clock.day;
    skyUniforms.uNight.value = clock.night;
    // aurora: the basket's weighted 24 h change (green up, amber down)
    const st = get().state;
    if (st) {
      const legs = st.legs.filter((l) => !l.reward && l.change24hPct != null);
      const ws = legs.reduce((x, l) => x + l.w, 0) || 1;
      const ch = st.sack?.value?.change24hPct ?? legs.reduce((x, l) => x + (l.change24hPct ?? 0) * l.w, 0) / ws;
      skyUniforms.uAur.value += (0.5 + Math.min(1.4, Math.abs(ch) / 8) - skyUniforms.uAur.value) * 0.01;
      skyUniforms.uAurA.value.lerp(ch >= 0 ? tint.setRGB(0.1, 0.95, 0.5) : tint.setRGB(0.95, 0.55, 0.12), 0.01);
      skyUniforms.uAurB.value.lerp(ch >= 0 ? tint.setRGB(0.08, 0.55, 0.65) : tint.setRGB(0.75, 0.2, 0.1), 0.01);
    }
    // sun by day, moon by night: same light, the shadow box centred on the player
    const isDay = clock.sun.y > -0.02;
    const dir = isDay ? clock.sun : nightDir.copy(clock.sun).multiplyScalar(-1).setY(Math.abs(clock.sun.y) + 0.35).normalize();
    const p = live.player.z === 100 ? scene.position : live.player;
    sun.current.position.set(p.x + dir.x * 80, p.y + dir.y * 80, p.z + dir.z * 80);
    sun.current.target.position.copy(p);
    const golden = Math.exp(-Math.abs(clock.sun.y - 0.05) * 7);
    sun.current.color.setRGB(1, 0.93, 0.82).lerp(tint.setRGB(1, 0.62, 0.36), golden * 0.8);
    if (!isDay) sun.current.color.setRGB(0.55, 0.65, 0.95);
    sun.current.intensity = isDay ? 2.8 * THREE.MathUtils.smoothstep(clock.sun.y, -0.02, 0.18) + 0.1 : 0.86;
    hemi.current.intensity = 0.56 + clock.day * 0.62;
    hemi.current.color.setRGB(0.62, 0.72, 0.9).lerp(tint.setRGB(0.12, 0.16, 0.28), 1 - clock.day);
    horizon(fog.color);
    fog.density = 0.009 + clock.night * 0.005;
    scene.environmentIntensity = 0.28 + clock.day * 0.4;
    gl.toneMappingExposure = 0.95 + clock.night * 0.35;
  });

  return (
    <>
      <mesh material={skyMat} frustumCulled={false} renderOrder={1000}><sphereGeometry args={[700, 48, 24]} /></mesh>
      <Environment files="/ph/hdri/blaubeuren_church_square_1k.hdr" />
      <hemisphereLight ref={hemi} args={[0x9fb4d8, 0x2a2622, 0.8]} />
      <directionalLight castShadow={!low} ref={sun} intensity={2.5} shadow-mapSize={lean?[1536,1536]:[2560,2560]} shadow-bias={-0.0004} shadow-normalBias={0.04}
        shadow-camera-left={-20} shadow-camera-right={20} shadow-camera-top={20} shadow-camera-bottom={-20} shadow-camera-near={1} shadow-camera-far={220} />
      <Snowfall low={low} />
    </>
  );
}

// ------------------------------------------------------------------ snowfall in a box around the camera
const SNOW_VS = /* glsl */ `
attribute float aSeed; uniform float uTime; uniform float uCount; uniform float uScale; uniform vec3 uCam; varying float vA;
void main(){
  float idx = float(gl_VertexID);
  vec3 p = position;
  p.y = mod(p.y - uTime * (0.7 + aSeed * 0.9), 40.0);
  p.x += sin(uTime * 0.5 + aSeed * 40.0) * 0.8 + uTime * 0.25;
  vec3 w = vec3(mod(p.x - uCam.x + 30.0, 60.0) - 30.0 + uCam.x, mod(p.y - uCam.y + 14.0, 40.0) + uCam.y - 14.0, mod(p.z - uCam.z + 30.0, 60.0) - 30.0 + uCam.z);
  vec4 mv = viewMatrix * vec4(w, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = uScale*min(51.0 * (0.4 + aSeed) / -mv.z, 6.5);
  vA = step(idx, uCount)*smoothstep(0.45,2.0,-mv.z);
}`;
const SNOW_FS = /* glsl */ `varying float vA; void main(){ vec2 c = gl_PointCoord - 0.5; float d = length(c); if (d > 0.5 || vA < 0.01) discard; gl_FragColor = vec4(vec3(0.96, 0.98, 1.0), (1.0-smoothstep(0.05, 0.5, d)) * 0.74); }`;
function Snowfall({ low }: { low: boolean }) {
  const MAX = 16000;
  const { geo, mat } = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(MAX * 3), seed = new Float32Array(MAX);
    for (let i = 0; i < MAX; i++) { pos[i * 3] = Math.random() * 60; pos[i * 3 + 1] = Math.random() * 40; pos[i * 3 + 2] = Math.random() * 60; seed[i] = Math.random(); }
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
    const m = new THREE.ShaderMaterial({ vertexShader: SNOW_VS, fragmentShader: SNOW_FS, transparent: true, depthWrite: false, fog: false,
      uniforms: { uScale:{ value:1 }, uTime: { value: 0 }, uCount: { value: 4000 }, uCam: { value: new THREE.Vector3() } } });
    return { geo: g, mat: m };
  }, []);
  useFrame((s) => {
    mat.uniforms.uScale.value = s.gl.getPixelRatio();
    mat.uniforms.uTime.value = s.clock.elapsedTime;
    mat.uniforms.uCam.value.copy(s.camera.position);
    const vol = get().state?.ambient.vol24Usd ?? 80000;
    const want = Math.min(MAX, 4600 + (vol / 300000) * 10800) * (low ? 0.35 : live.constrained?.62:1);
    mat.uniforms.uCount.value += (want - mat.uniforms.uCount.value) * 0.02;
    geo.setDrawRange(0,s.camera.position.z>180?0:Math.ceil(mat.uniforms.uCount.value));
  });
  return <points geometry={geo} material={mat} frustumCulled={false} />;
}
