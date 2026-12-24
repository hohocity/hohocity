import * as THREE from "three";
import {clock} from "./sky";

// Air with depth to it. Every fogged material in the game goes through this one patch: haze settles in the streets
// and thins with height, scatters light around the sun or moon, and picks up the glow of the town after dark.
// Float32Arrays keep their identity when three.js clones a shader's uniforms, so one write updates them all.
export const airSun=new Float32Array([0,1,0,0]);       // xyz towards the sun or moon, w strength
const airGlow=new Float32Array([1,.8,.6,0]);           // rgb of the scattered light, w town glow
for(const lib of Object.values(THREE.ShaderLib) as {uniforms:Record<string,THREE.IUniform>}[])if(lib.uniforms?.fogColor){
  lib.uniforms.airSun={value:airSun};lib.uniforms.airGlow={value:airGlow};
}
const C=THREE.ShaderChunk as Record<string,string>;
C.fog_pars_vertex=`#ifdef USE_FOG
  varying float vFogDepth; varying vec3 vAirRay;
#endif`;
C.fog_vertex=`#ifdef USE_FOG
  vFogDepth=-mvPosition.z; vAirRay=(vec4(mvPosition.xyz,0.)*viewMatrix).xyz;
#endif`;
C.fog_pars_fragment=`#ifdef USE_FOG
  uniform vec3 fogColor; uniform vec4 airSun; uniform vec4 airGlow; varying float vFogDepth; varying vec3 vAirRay;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear; uniform float fogFar;
  #endif
#endif`;
C.fog_fragment=`#ifdef USE_FOG
  #ifdef FOG_EXP2
    float airLen=length(vAirRay);
    vec3 airDir=vAirRay/max(airLen,.001);
    // Mean density along the ray for haze that falls off with height.
    float airRise=clamp(vAirRay.y*.075,-6.,6.);
    float airMean=exp(-.075*max(cameraPosition.y,0.))*(abs(airRise)<.001?1.:(1.-exp(-airRise))/airRise);
    float airDepth=fogDensity*airLen*mix(.55,1.18,clamp(airMean,0.,1.4));
    float fogFactor=1.-exp(-airDepth*airDepth);
    float airToward=max(dot(airDir,airSun.xyz),0.);
    vec3 airColor=fogColor+airGlow.rgb*airSun.w*(.55*pow(airToward,5.)+.9*pow(airToward,32.));
    vec2 airAt=cameraPosition.xz+vAirRay.xz;
    float airTown=airGlow.w*exp(-.0011*dot(airAt,airAt))*exp(-.11*max(cameraPosition.y+vAirRay.y,0.));
    airColor+=vec3(.34,.165,.06)*airTown;
  #else
    float fogFactor=smoothstep(fogNear,fogFar,vFogDepth); vec3 airColor=fogColor;
  #endif
  gl_FragColor.rgb=mix(gl_FragColor.rgb,airColor,fogFactor);
#endif`;

const moon=new THREE.Vector3();
export function updateAir(){
  const day=clock.sun.y>-.02;
  const d=day?clock.sun:moon.copy(clock.sun).multiplyScalar(-1).setY(Math.abs(clock.sun.y)+.35).normalize();
  const golden=Math.exp(-Math.abs(clock.sun.y-.05)*7);
  airSun[0]=d.x;airSun[1]=d.y;airSun[2]=d.z;airSun[3]=day?.24+.5*golden:.16;
  if(day){airGlow[0]=1;airGlow[1]=.86-.34*golden;airGlow[2]=.66-.44*golden}
  else{airGlow[0]=.34;airGlow[1]=.47;airGlow[2]=.8}
  airGlow[3]=clock.night;
}
