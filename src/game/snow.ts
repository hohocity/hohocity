// Snow on everything: a material patch that lays a soft, glinting snow layer on every upward-facing surface (roofs,
// sills, ledges, branches), with a noisy edge so it reads as drifted snow, not paint. Works with instancing.
import * as THREE from "three";

const NOISE = /* glsl */ `
float sHash(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float sNoise(vec3 p){ vec3 i = floor(p), f = fract(p); vec3 u = f*f*(3.0-2.0*f);
  return mix(mix(mix(sHash(i), sHash(i+vec3(1,0,0)), u.x), mix(sHash(i+vec3(0,1,0)), sHash(i+vec3(1,1,0)), u.x), u.y),
             mix(mix(sHash(i+vec3(0,0,1)), sHash(i+vec3(1,0,1)), u.x), mix(sHash(i+vec3(0,1,1)), sHash(i+vec3(1,1,1)), u.x), u.y), u.z); }
`;

export const snowUniforms = { uSnow: { value: 1.0 } };

/** Patch a material in place (call once per material). amount: how readily snow settles (1 = roofs, 0.6 = branches). */
export function snowify<M extends THREE.Material>(m: M, amount = 1, key = "snow"): M {
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    prev?.call(m, sh, r);
    sh.uniforms.uSnow = snowUniforms.uSnow;
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vSWN; varying vec3 vSWP;")
      .replace("#include <worldpos_vertex>", `#include <worldpos_vertex>
        vec4 sw = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          sw = instanceMatrix * sw;
        #endif
        vSWP = (modelMatrix * sw).xyz;
        vSWN = normalize((vec4(transformedNormal, 0.0) * viewMatrix).xyz);`);
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vSWN; varying vec3 vSWP; uniform float uSnow;\n" + NOISE)
      .replace("#include <map_fragment>", `#include <map_fragment>
        float sn = sNoise(vSWP * 2.2) * 0.6 + sNoise(vSWP * 7.0) * 0.4;
        float up = vSWN.y + (sn - 0.5) * 0.22;
        float snowK = smoothstep(${(0.74 - 0.3 * amount).toFixed(3)}, ${(0.86 - 0.26 * amount).toFixed(3)}, up) * uSnow;
        vec3 snowC = mix(vec3(0.80, 0.85, 0.93), vec3(0.97, 0.98, 1.0), sn);
        diffuseColor.rgb = mix(diffuseColor.rgb, snowC, snowK);`)
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, 0.62, snowK);")
      .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\n metalnessFactor = mix(metalnessFactor, 0.0, snowK);");
  };
  const pk = m.customProgramCacheKey?.bind(m);
  m.customProgramCacheKey = () => (pk ? pk() : "") + key + amount;
  m.needsUpdate = true;
  return m;
}
