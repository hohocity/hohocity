// The night around the village. Everything that moves here is driven by data:
//  snow       = 24 h volume across the basket (more trading, heavier snowfall)
//  aurora     = the basket's 24 h change (green-teal when up, amber when down, brighter the bigger the move)
//  smoke      = chimneys puff on their building's events; the furnace stack carries the burns of the last hour
//  stars      = fixed; the moon and day/night follow UTC (it is always night at the North Pole in December)
import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { get } from "../data";
import { fx } from "./fx";
import { quality, reducedMotion } from "./quality";
import type { Layout } from "./Village";

const SKY_VS = /* glsl */ `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z = gl_Position.w; }`;
const SKY_FS = /* glsl */ `
varying vec3 vDir; uniform float uTime; uniform float uAur; uniform vec3 uAurA; uniform vec3 uAurB;
float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float n(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.0-2.0*f); return mix(mix(h(i), h(i+vec2(1,0)), u.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), u.x), u.y); }
float fbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++){ v += a*n(p); p *= 2.02; a *= 0.5; } return v; }
void main(){
  vec3 d = normalize(vDir);
  float y = d.y;
  vec3 col = mix(vec3(0.020, 0.028, 0.050), vec3(0.004, 0.006, 0.014), smoothstep(-0.05, 0.6, y));
  col += vec3(0.05, 0.04, 0.035) * exp(-abs(y) * 14.0);                         // a faint warm horizon (village glow)
  // stars
  vec2 sp = vec2(atan(d.z, d.x) * 180.0, y * 260.0);
  float st = step(0.9975, h(floor(sp))) * smoothstep(0.02, 0.25, y);
  st *= 0.6 + 0.4 * sin(uTime * (1.0 + h(floor(sp) + 3.0) * 3.0) + h(floor(sp)) * 6.28);
  col += vec3(0.9, 0.92, 1.0) * st;
  // aurora: curtains in the north (three.js -z), height-faded, slowly drifting
  float az = atan(d.x, -d.z);
  float band = exp(-pow((y - 0.32 - 0.08 * sin(az * 2.0 + uTime * 0.05)) / 0.16, 2.0));
  float curtain = fbm(vec2(az * 3.5 + uTime * 0.03, y * 2.0)) ;
  float rays = pow(fbm(vec2(az * 22.0 + uTime * 0.12 + curtain * 3.0, 0.5)), 2.2);
  float north = smoothstep(-0.2, 0.8, cos(az));
  float a = band * rays * north * uAur;
  vec3 ac = mix(uAurA, uAurB, smoothstep(0.25, 0.55, y));
  col += ac * a * 1.6;
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

function aurora() {
  // the basket's 24 h change, weighted like the recipe
  const st = get().state;
  if (!st) return { amp: 0.6, up: true };
  const legs = st.legs.filter((l) => !l.reward && l.change24hPct != null);
  const wsum = legs.reduce((x, l) => x + l.w, 0) || 1;
  const ch = st.sack?.value?.change24hPct ?? legs.reduce((x, l) => x + (l.change24hPct ?? 0) * l.w, 0) / wsum;
  return { amp: 0.45 + Math.min(1.4, Math.abs(ch) / 8), up: ch >= 0, ch };
}

export function Sky() {
  const mat = useMemo(() => new THREE.ShaderMaterial({
    vertexShader: SKY_VS, fragmentShader: SKY_FS, side: THREE.BackSide, depthWrite: false,
    uniforms: { uTime: { value: 0 }, uAur: { value: 0.8 }, uAurA: { value: new THREE.Color(0.1, 0.9, 0.55) }, uAurB: { value: new THREE.Color(0.1, 0.55, 0.6) } },
  }), []);
  useFrame((s) => {
    mat.uniforms.uTime.value = reducedMotion ? 0 : s.clock.elapsedTime;
    const a = aurora();
    mat.uniforms.uAur.value += (a.amp - mat.uniforms.uAur.value) * 0.01;
    const A = mat.uniforms.uAurA.value as THREE.Color, B = mat.uniforms.uAurB.value as THREE.Color;
    A.lerp(a.up ? new THREE.Color(0.1, 0.95, 0.5) : new THREE.Color(0.95, 0.55, 0.12), 0.01);
    B.lerp(a.up ? new THREE.Color(0.08, 0.55, 0.65) : new THREE.Color(0.75, 0.2, 0.1), 0.01);
  });
  return <mesh material={mat} frustumCulled={false} renderOrder={-10}><sphereGeometry args={[400, 48, 24]} /></mesh>;
}

// ------------------------------------------------------------------ snow
const SNOW_VS = /* glsl */ `
attribute float aSeed; uniform float uTime; uniform float uCount; uniform float uSize; varying float vA;
void main(){
  float idx = float(gl_VertexID);
  vec3 p = position;
  float fall = 0.6 + aSeed * 0.9;
  p.y = mod(p.y - uTime * fall, 34.0) - 1.0;
  p.x += sin(uTime * 0.4 + aSeed * 40.0) * 0.6;
  p.z += cos(uTime * 0.33 + aSeed * 30.0) * 0.6;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = uSize * (0.6 + aSeed) / -mv.z;
  vA = step(idx, uCount) * smoothstep(-1.0, 2.0, p.y);
}`;
const SNOW_FS = /* glsl */ `varying float vA; void main(){ vec2 c = gl_PointCoord - 0.5; float d = length(c); if (d > 0.5) discard; gl_FragColor = vec4(vec3(0.95, 0.97, 1.0), vA * smoothstep(0.5, 0.1, d) * 0.85); }`;

export function Snow() {
  const MAX = 14000;
  const { geo, mat } = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(MAX * 3), seed = new Float32Array(MAX);
    for (let i = 0; i < MAX; i++) {
      const r = 34 * Math.sqrt(Math.random()), a = Math.random() * Math.PI * 2;
      pos[i * 3] = r * Math.cos(a); pos[i * 3 + 1] = Math.random() * 34; pos[i * 3 + 2] = r * Math.sin(a);
      seed[i] = Math.random();
    }
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
    const m = new THREE.ShaderMaterial({ vertexShader: SNOW_VS, fragmentShader: SNOW_FS, transparent: true, depthWrite: false,
      uniforms: { uTime: { value: 0 }, uCount: { value: 3000 }, uSize: { value: 70 } } });
    return { geo: g, mat: m };
  }, []);
  useFrame((s) => {
    mat.uniforms.uTime.value = reducedMotion ? 0 : s.clock.elapsedTime;
    const vol = get().state?.ambient.vol24Usd ?? 50000;
    // $0 -> 1,500 flakes, $300K+ -> 14,000; phones a third
    const want = Math.min(MAX, 1500 + (vol / 300000) * 12500) * (quality.low ? 0.33 : 1);
    mat.uniforms.uCount.value += (want - mat.uniforms.uCount.value) * 0.02;
    mat.uniforms.uSize.value = 70 * (s.gl.getPixelRatio());
  });
  return <points geometry={geo} material={mat} frustumCulled={false} />;
}

// ------------------------------------------------------------------ chimney smoke (soft sprites rising and drifting)
const SMOKE_VS = /* glsl */ `
attribute float aSeed; attribute vec3 aOrigin; uniform float uTime; uniform float uRate[16]; varying float vA;
void main(){
  int src = int(position.x);
  float life = 7.0;
  float t = mod(uTime + aSeed * life, life) / life;
  vec3 p = aOrigin + vec3(t * 2.4 + sin(aSeed * 20.0 + uTime * 0.3) * 0.5 * t, t * 7.0, -t * 1.2 + cos(aSeed * 13.0) * 0.4 * t);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = (90.0 + 520.0 * t) / -mv.z;
  float rate = uRate[src];
  vA = smoothstep(0.0, 0.08, t) * (1.0 - t) * step(aSeed, rate) * 0.42;
}`;
const SMOKE_FS = /* glsl */ `varying float vA; void main(){ vec2 c = gl_PointCoord - 0.5; float d = length(c); float s = smoothstep(0.5, 0.0, d); gl_FragColor = vec4(vec3(0.55, 0.55, 0.58), vA * s * s); }`;

export function Smoke({ layout }: { layout: Layout }) {
  const srcs = useMemo(() => Object.entries(layout.anchors).filter(([k]) => k.endsWith("smoke")).slice(0, 16), [layout]);
  const { geo, mat } = useMemo(() => {
    const per = 40;
    const n = srcs.length * per;
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(n * 3), org = new Float32Array(n * 3), seed = new Float32Array(n);
    srcs.forEach(([, a], s) => {
      for (let i = 0; i < per; i++) {
        const k = s * per + i;
        pos[k * 3] = s; org.set(a.p, k * 3); seed[k] = Math.random();
      }
    });
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("aOrigin", new THREE.BufferAttribute(org, 3));
    g.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
    const m = new THREE.ShaderMaterial({ vertexShader: SMOKE_VS, fragmentShader: SMOKE_FS, transparent: true, depthWrite: false,
      uniforms: { uTime: { value: 0 }, uRate: { value: new Array(16).fill(0.5) } } });
    return { geo: g, mat: m };
  }, [srcs]);
  useFrame((s) => {
    mat.uniforms.uTime.value = s.clock.elapsedTime;
    const rate = mat.uniforms.uRate.value as number[];
    srcs.forEach(([k], i) => {
      // the furnace stack smokes with the furnace; the factory with recent mints; homes keep a steady hearth
      const want = k === "furnace_smoke" ? Math.min(1, fx.fireNow / 6) : k.startsWith("factory") ? 0.35 + fx.roar * 0 : 0.45;
      rate[i] += (want - rate[i]) * 0.02;
    });
  });
  return <points geometry={geo} material={mat} frustumCulled={false} />;
}

// ------------------------------------------------------------------ bursts: sparks from the furnace, coins over an ornament, fireworks
const BURST_VS = /* glsl */ `
attribute vec3 aVel; attribute float aT0; attribute vec3 aCol; uniform float uTime; varying vec3 vCol; varying float vA;
void main(){
  float t = uTime - aT0;
  vec3 p = position + aVel * t + vec3(0.0, -4.9, 0.0) * t * t * 0.55;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = 55.0 / -mv.z;
  vA = (t > 0.0 && t < 2.6) ? (1.0 - t / 2.6) : 0.0;
  vCol = aCol;
}`;
const BURST_FS = /* glsl */ `varying vec3 vCol; varying float vA; void main(){ vec2 c = gl_PointCoord - 0.5; float d = length(c); if (d > 0.5) discard; gl_FragColor = vec4(vCol * 3.0, vA * smoothstep(0.5, 0.0, d)); }`;

export function Bursts() {
  const N = 6000;
  const ref = useRef(0);
  const { geo, mat } = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    g.setAttribute("aVel", new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    g.setAttribute("aT0", new THREE.BufferAttribute(new Float32Array(N).fill(-99), 1));
    g.setAttribute("aCol", new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    const m = new THREE.ShaderMaterial({ vertexShader: BURST_VS, fragmentShader: BURST_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 } } });
    return { geo: g, mat: m };
  }, []);
  const emit = (now: number, pos: [number, number, number], n: number, col: THREE.Color, speed: number, up: number, spread: number) => {
    const P = geo.attributes.position as THREE.BufferAttribute, V = geo.attributes.aVel as THREE.BufferAttribute;
    const T = geo.attributes.aT0 as THREE.BufferAttribute, C = geo.attributes.aCol as THREE.BufferAttribute;
    for (let i = 0; i < n; i++) {
      const k = ref.current++ % N;
      P.setXYZ(k, pos[0], pos[1], pos[2]);
      const a = Math.random() * Math.PI * 2, e = Math.acos(1 - Math.random() * spread);
      const s = speed * (0.4 + Math.random() * 0.6);
      V.setXYZ(k, Math.sin(e) * Math.cos(a) * s, Math.cos(e) * s + up, Math.sin(e) * Math.sin(a) * s);
      T.setX(k, now + Math.random() * 0.15);
      const c = col.clone().offsetHSL(0, 0, (Math.random() - 0.5) * 0.15);
      C.setXYZ(k, c.r, c.g, c.b);
    }
    P.needsUpdate = V.needsUpdate = T.needsUpdate = C.needsUpdate = true;
  };
  useFrame((s) => {
    const now = s.clock.elapsedTime;
    mat.uniforms.uTime.value = now;
    const t = performance.now();
    for (const b of fx.sparks.splice(0)) if (b.at <= t) emit(now, b.pos, b.n, new THREE.Color(b.color), 6, 3, 0.6);
    for (const b of fx.coinRain.splice(0)) emit(now, b.pos, 120, new THREE.Color(0xd6b26a), 2.5, 1.5, 2);
    for (const b of fx.fireworks.splice(0)) emit(now, b.pos, 420, new THREE.Color(b.color), 9, 0, 2);
  });
  return <points geometry={geo} material={mat} frustumCulled={false} />;
}
