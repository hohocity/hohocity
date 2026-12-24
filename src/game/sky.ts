// The clock: a full day/night cycle that repeats (one North Pole day = DAY_MIN minutes), shared by the sky, the lights,
// the windows, the lamps and the fog. ?time=0.5 pins it (0 = midnight, 0.25 = sunrise, 0.5 = noon, 0.75 = sunset).
import * as THREE from "three";

export const DAY_MIN = 16;
import {director} from "./director";
const pinned = typeof location !== "undefined" ? new URLSearchParams(location.search).get("time") : null;
const start = Date.now() - (0.786 * DAY_MIN * 60e3); // open at blue hour

export const clock = {
  /** 0..1 through the day */
  t: 0.3,
  /** 1 at noon, 0 at night (smooth) */
  day: 1,
  /** 1 deep night */
  night: 0,
  sun: new THREE.Vector3(),
  update() {
    const finale=director.on && director.shot?.finale && director.shot.until>performance.now();
    this.t = finale ? .94 : pinned != null ? Number(pinned) : (((Date.now() - start) / (DAY_MIN * 60e3)) % 1);
    const a = (this.t - 0.25) * Math.PI * 2; // sunrise at 0.25
    this.sun.set(Math.cos(a) * 0.55, Math.sin(a), -0.62).normalize();
    this.day = THREE.MathUtils.smoothstep(this.sun.y, -0.08, 0.22);
    this.night = 1 - THREE.MathUtils.smoothstep(this.sun.y, -0.25, 0.02);
  },
};
clock.update();

export const skyUniforms = {
  uTime: { value: 0 }, uSun: { value: clock.sun }, uDay: { value: 1 }, uNight: { value: 0 }, uAur: { value: 0.8 },
  uAurA: { value: new THREE.Color(0.1, 0.9, 0.55) }, uAurB: { value: new THREE.Color(0.1, 0.55, 0.6) },
};

export const SKY_VS = /* glsl */ `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }`;
export const SKY_FS = /* glsl */ `
varying vec3 vDir; uniform float uTime; uniform vec3 uSun; uniform float uDay; uniform float uNight; uniform float uAur; uniform vec3 uAurA; uniform vec3 uAurB;
float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float n(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.0-2.0*f); return mix(mix(h(i), h(i+vec2(1,0)), u.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), u.x), u.y); }
float fbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++){ v += a*n(p); p *= 2.02; a *= 0.5; } return v; }
void main(){
  vec3 d = normalize(vDir);
  float y = max(d.y, -0.2);
  float sunUp = uSun.y;
  // day: cold blue zenith to pale horizon; night: deep navy; golden hour tints the horizon toward the sun
  vec3 dayZ = vec3(0.23, 0.42, 0.72), dayH = vec3(0.78, 0.85, 0.92);
  vec3 nightZ = vec3(0.005, 0.009, 0.022), nightH = vec3(0.048, 0.084, 0.155);
  vec3 col = mix(mix(nightH, nightZ, smoothstep(0.0, 0.6, y)), mix(dayH, dayZ, smoothstep(0.0, 0.7, y)), uDay);
  float toward = max(dot(normalize(vec3(d.x, 0.0, d.z)), normalize(vec3(uSun.x, 0.0, uSun.z))), 0.0);
  float golden = exp(-abs(sunUp - 0.03) * 9.0);
  col += vec3(1.0, 0.45, 0.16) * golden * pow(toward, 3.0) * exp(-y * 5.0) * 0.9;
  col += vec3(0.9, 0.35, 0.22) * golden * exp(-y * 3.0) * 0.18;
  // sun disc + glow
  float sd = max(dot(d, normalize(uSun)), 0.0);
  col += vec3(1.0, 0.92, 0.75) * (pow(sd, 900.0) * 30.0 + pow(sd, 12.0) * 0.25) * smoothstep(-0.05, 0.05, sunUp);
  // clouds (thin winter cirrus), lit warm at dusk
  vec2 cuv = d.xz / max(y + 0.15, 0.05) * 0.6 + uTime * 0.004;
  float cl = smoothstep(0.55, 0.85, fbm(cuv * 1.3)) * smoothstep(0.0, 0.25, y);
  col = mix(col, mix(vec3(0.06, 0.07, 0.1), mix(vec3(1.0, 0.65, 0.45), vec3(0.97, 0.98, 1.0), uDay), max(uDay, golden)), cl * 0.55);
  // stars and the moon at night
  vec2 sp = vec2(atan(d.z, d.x) * 180.0, y * 260.0);
  float st = step(0.9972, h(floor(sp))) * (1.-smoothstep(.06,.43,length(fract(sp)-.5))) * smoothstep(0.05, 0.3, y) * (0.6 + 0.4 * sin(uTime * (1.0 + h(floor(sp) + 3.0) * 3.0)));
  col += vec3(0.9, 0.92, 1.0) * st * uNight * (1.0 - cl);
  float md = max(dot(d, normalize(-uSun + vec3(0.2, 0.0, 0.1))), 0.0);
  col += vec3(0.85, 0.9, 1.0) * (pow(md, 2200.0) * 6.0 + pow(md, 40.0) * 0.06) * uNight;
  // aurora curtains in the north (-z): the basket's 24 h change sets colour and strength
  float az = atan(d.x, -d.z);
  float bandY = (y - 0.31 - 0.085 * sin(az * 2.0 + uTime * 0.05) - 0.03*sin(az*7.0-uTime*.12))/.13;
  float band = exp(-bandY*bandY);
  float rays = 0.;
  if(uNight*band>.003 && abs(az)<1.8) rays = pow(fbm(vec2(az * 20.0 + uTime * 0.1 + fbm(vec2(az * 3.0, y * 2.0)) * 3.0, 0.5)), 2.2);
  float north = smoothstep(-0.2, 0.8, cos(az));
  col += mix(uAurA, uAurB, smoothstep(0.25, 0.55, y)) * band * rays * north * uAur * uNight * 1.8;
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** fog colour follows the horizon */
export function horizon(target: THREE.Color) {
  const day = new THREE.Color(0.74, 0.8, 0.88), night = new THREE.Color(0.042, 0.076, 0.14), dusk = new THREE.Color(0.55, 0.42, 0.42);
  const golden = Math.exp(-Math.abs(clock.sun.y - 0.03) * 9);
  return target.copy(night).lerp(day, clock.day).lerp(dusk, golden * 0.35);
}

// ------------------------------------------------------------------ night glass: kit windows glow warm after dusk
const glassUniform = { uNightK: { value: 0 } };
export function nightGlass(m: THREE.MeshStandardMaterial) {
  m.transparent = false; m.opacity = 1; m.color = new THREE.Color(0x1c2733); m.roughness = 0.12; m.metalness = 0; m.side = THREE.DoubleSide;
  m.emissive = new THREE.Color(1.0, 0.62, 0.3);
  m.emissiveIntensity = 0;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uNightK = glassUniform.uNightK;
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float uNightK;")
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n totalEmissiveRadiance = emissive * (0.15 + 3.2 * uNightK);");
  };
  m.customProgramCacheKey = () => "glass";
  return m;
}
export function updateGlass() { glassUniform.uNightK.value = THREE.MathUtils.smoothstep(clock.night, 0.1, 0.7); }
