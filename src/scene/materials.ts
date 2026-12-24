// Materials for the baked village. Light comes from the Cycles lightmaps; surface comes from here, procedural and
// world-space so nothing visibly repeats: glinting snow, trodden paths, fieldstone, lime plaster, oak, brick, slate,
// needles, and the black-marble plinth with gold veins. Baked surfaces take reflections from the environment but not
// its diffuse light (that is already in the bake); realtime lights (the furnace flare, the sleigh lantern) add on top.
import * as THREE from "three";

export const GLSL_NOISE = /* glsl */ `
float mHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
float mHash3(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453123); }
float mNoise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.0-2.0*f);
  return mix(mix(mHash(i), mHash(i+vec2(1,0)), u.x), mix(mHash(i+vec2(0,1)), mHash(i+vec2(1,1)), u.x), u.y); }
float mFbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++){ v += a*mNoise(p); p = p*2.03 + vec2(1.7, 9.2); a *= 0.5; } return v; }
vec2 mMarble(vec2 p, float seed){
  float n = mFbm(p*0.55 + seed);
  float w = mFbm(p*1.9 + n*2.2 + seed*3.1);
  float v1 = 1.0 - abs(sin((p.x*0.55 + p.y*0.32)*2.2 + n*3.2 + w*1.1 + seed));
  float v2 = 1.0 - abs(sin((p.x*-0.38 + p.y*0.75)*3.6 + w*3.4 + n*1.5 + seed*2.0));
  float vein = pow(v1, 44.0) + 0.5*pow(v2, 90.0) + 0.12*pow(v1, 7.0)*w;
  return vec2(clamp(vein, 0.0, 1.0), mFbm(p*0.35 + 4.0 + seed));
}
// a cell pattern for stones: x = distance to the cell edge, y = cell id
vec2 mCells(vec2 p){
  vec2 i = floor(p), f = fract(p); float d1 = 8.0, d2 = 8.0; float id = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(x, y); vec2 o = vec2(mHash(i + g), mHash(i + g + 7.3)) * 0.8 + 0.1;
    float d = length(g + o - f);
    if (d < d1) { d2 = d1; d1 = d; id = mHash(i + g + 3.1); } else if (d < d2) d2 = d;
  }
  return vec2(d2 - d1, id);
}
`;

const tri = /* glsl */ `
vec3 triW(sampler2D t, vec3 p, vec3 n, float s){
  vec3 b = pow(abs(n), vec3(6.0)); b /= (b.x + b.y + b.z);
  return texture2D(t, p.zy*s).rgb*b.x + texture2D(t, p.xz*s).rgb*b.y + texture2D(t, p.xy*s).rgb*b.z;
}
vec2 planar(vec3 p, vec3 n){ vec3 a = abs(n); return a.y > max(a.x, a.z) ? p.xz : (a.x > a.z ? p.zy : p.xy); }`;

export type Kind = "snow" | "path" | "stone" | "plaster" | "timber" | "brick" | "roof" | "rock" | "wood" | "marble" | "needles" | "bark" | "iron";

export const KIND_OF: Record<string, Kind> = {
  M_snow: "snow", M_path: "path", M_stone: "stone", M_plaster: "plaster", M_timber: "timber", M_brick: "brick", M_roof: "roof",
  M_rock: "rock", M_wood: "wood", M_marble: "marble", M_needles: "needles", M_bark: "bark", M_iron: "iron",
};

const ALBEDO: Record<Kind, string> = {
  snow: /* glsl */ `
    float sn = mFbm(vWPos.xz * 0.6) * 0.5 + mFbm(vWPos.xz * 3.0) * 0.5;
    vec3 col = mix(vec3(0.80, 0.84, 0.92), vec3(0.95, 0.96, 0.98), sn);
    diffuseColor.rgb *= col;
    // glints: tiny facets that catch the light when the eye and light line up
    vec3 cell = floor(vWPos * 38.0);
    float g = mHash3(cell);
    vec3 V = normalize(cameraPosition - vWPos);
    float facing = pow(max(dot(normalize(vec3(mHash3(cell+1.3)-0.5, 1.0, mHash3(cell+2.7)-0.5)), normalize(V + vec3(0.2, 0.8, -0.3))), 0.0), 60.0);
    vGlint = step(0.93, g) * facing;
    vRough = 0.62;`,
  path: /* glsl */ `
    vec2 c = mCells(vWPos.xz * 2.2);
    float n = mFbm(vWPos.xz * 1.3);
    vec3 cob = mix(vec3(0.30, 0.27, 0.24), vec3(0.42, 0.38, 0.33), c.y);
    float joint = 1.0 - smoothstep(0.02, 0.09, c.x);
    vec3 col = mix(cob, vec3(0.86, 0.88, 0.93), clamp(joint * 0.9 + smoothstep(0.45, 0.75, n) * 0.7, 0.0, 1.0));
    diffuseColor.rgb *= col; vRough = mix(0.35, 0.7, joint);`,
  stone: /* glsl */ `
    vec2 sp = planar(vWPos, vWNrm) * vec2(1.6, 2.4);
    vec2 c = mCells(sp);
    float n = mFbm(sp * 3.0);
    vec3 col = mix(vec3(0.34, 0.31, 0.28), vec3(0.50, 0.46, 0.40), c.y) * (0.8 + 0.4 * n);
    col = mix(col, vec3(0.18, 0.16, 0.15), 1.0 - smoothstep(0.03, 0.1, c.x));
    col = mix(col, vec3(0.88, 0.9, 0.95), smoothstep(0.55, 0.9, vWNrm.y) * 0.8);
    diffuseColor.rgb *= col; vRough = 0.8;`,
  plaster: /* glsl */ `
    vec3 st = triW(uTex, vWPos, vWNrm, 0.35);
    float l = dot(st, vec3(0.333));
    diffuseColor.rgb *= vec3(0.80, 0.73, 0.62) * (0.82 + 0.3 * l); vRough = 0.85;`,
  timber: /* glsl */ `
    vec3 st = triW(uTex2, vWPos, vWNrm, 0.7);
    diffuseColor.rgb *= st * 0.55; vRough = 0.55;`,
  wood: /* glsl */ `
    vec3 st = triW(uTex2, vWPos, vWNrm, 0.5);
    diffuseColor.rgb *= st * vec3(1.15, 0.95, 0.8); vRough = 0.5;`,
  brick: /* glsl */ `
    vec2 bp = planar(vWPos, vWNrm) * vec2(4.2, 8.6);
    float row = floor(bp.y);
    bp.x += mod(row, 2.0) * 0.5;
    vec2 f = fract(bp);
    float id = mHash(floor(bp));
    float mortar = 1.0 - smoothstep(0.0, 0.06, min(min(f.x, 1.0 - f.x) * 0.5, min(f.y, 1.0 - f.y)));
    vec3 col = mix(vec3(0.36, 0.13, 0.08), vec3(0.50, 0.22, 0.13), id) * (0.85 + 0.3 * mNoise(bp * 3.0));
    col = mix(col, vec3(0.55, 0.52, 0.48), mortar);
    col = mix(col, vec3(0.06, 0.05, 0.05), smoothstep(0.6, 1.0, mFbm(vWPos.xz * 0.5 + vWPos.y * 0.3)) * 0.5);
    diffuseColor.rgb *= col; vRough = 0.8;`,
  roof: /* glsl */ `
    vec2 rp = planar(vWPos, vWNrm) * vec2(3.0, 5.0);
    rp.x += mod(floor(rp.y), 2.0) * 0.5;
    vec2 f = fract(rp);
    vec3 col = vec3(0.14, 0.13, 0.13) * (0.75 + 0.5 * mHash(floor(rp)));
    col *= 1.0 - 0.5 * (1.0 - smoothstep(0.0, 0.08, f.y));
    diffuseColor.rgb *= col; vRough = 0.55;`,
  rock: /* glsl */ `
    float n = mFbm(vWPos.xz * 0.8 + vWPos.y * 0.6);
    float n2 = mFbm(vWPos.xy * 2.4 + vWPos.z);
    vec3 col = mix(vec3(0.16, 0.16, 0.16), vec3(0.32, 0.30, 0.28), n) * (0.7 + 0.5 * n2);
    col = mix(col, vec3(0.86, 0.89, 0.94), smoothstep(0.5, 0.95, vWNrm.y + n2 * 0.25));
    diffuseColor.rgb *= col; vRough = 0.85;`,
  marble: /* glsl */ `
    vec3 mp = vWPos * 0.55;
    vec2 mm = mMarble(vec2(atan(vWPos.z, vWPos.x) * 9.0, mp.y * 3.0) + mp.xz * 0.4, 2.0);
    vec3 col = mix(vec3(0.014, 0.012, 0.011), vec3(0.03, 0.026, 0.022), mm.y);
    col = mix(col, vec3(0.42, 0.33, 0.18), mm.x * 0.75);
    diffuseColor.rgb *= col; vRough = mix(0.08, 0.2, mm.x); vVein = mm.x;`,
  needles: /* glsl */ `
    float n = mFbm(vWPos.xz * 6.0 + vWPos.y * 4.0);
    float strand = mNoise(vec2(atan(vWPos.z, vWPos.x) * 40.0, vWPos.y * 22.0));
    vec3 col = mix(vec3(0.02, 0.05, 0.03), vec3(0.06, 0.12, 0.07), n) * (0.6 + 0.6 * strand);
    col = mix(col, vec3(0.8, 0.84, 0.9), smoothstep(0.72, 0.95, n) * 0.35);
    diffuseColor.rgb *= col; vRough = 0.75;`,
  bark: /* glsl */ `
    float n = mNoise(vec2(atan(vWPos.z, vWPos.x) * 10.0, vWPos.y * 2.0));
    diffuseColor.rgb *= vec3(0.12, 0.08, 0.055) * (0.6 + 0.7 * n); vRough = 0.9;`,
  iron: /* glsl */ `diffuseColor.rgb *= vec3(0.05, 0.048, 0.046); vRough = 0.45;`,
};

export function villageMaterial(kind: Kind, lightMap: THREE.Texture | undefined, lmScale: number, tex: { plaster: THREE.Texture; wood: THREE.Texture }) {
  const metal = kind === "iron";
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, metalness: metal ? 0.7 : 0 });
  if (lightMap) {
    m.lightMap = lightMap;
    m.lightMapIntensity = lmScale * Math.PI;
  }
  const u: Record<string, THREE.IUniform> = { uTex: { value: tex.plaster }, uTex2: { value: tex.wood } };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWPos; varying vec3 vWNrm;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz; vWNrm = normalize(mat3(modelMatrix) * objectNormal);");
    const lfm = lightMap ? THREE.ShaderChunk.lights_fragment_maps.replace("iblIrradiance += getIBLIrradiance( geometryNormal );", "") : THREE.ShaderChunk.lights_fragment_maps;
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWPos; varying vec3 vWNrm; uniform sampler2D uTex; uniform sampler2D uTex2; float vRough = 0.5; float vVein = 0.0; float vGlint = 0.0;\n" + GLSL_NOISE + tri)
      .replace("#include <map_fragment>", "#include <map_fragment>\n" + ALBEDO[kind])
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = vRough;")
      .replace("#include <lights_fragment_maps>", lfm)
      .replace("#include <opaque_fragment>", kind === "snow" ? "outgoingLight += vec3(1.0, 0.97, 0.92) * vGlint * 2.2 * (0.25 + dot(outgoingLight, vec3(0.6)));\n#include <opaque_fragment>" : "#include <opaque_fragment>");
  };
  m.customProgramCacheKey = () => "np-" + kind + (lightMap ? "-lm" : "");
  return m;
}

export function brass(rough = 0.28, tone = 1) {
  return new THREE.MeshStandardMaterial({ color: new THREE.Color(0.86 * tone, 0.64 * tone, 0.32 * tone), metalness: 1, roughness: rough });
}
export function glow(color: THREE.ColorRepresentation, strength: number) {
  return new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(strength), toneMapped: true });
}
/** Props: porcelain-figurine finish (a clearcoat over the colour) so figures read as collectible pieces on the plinth. */
export function porcelain(color: THREE.ColorRepresentation, rough = 0.45) {
  return new THREE.MeshPhysicalMaterial({ color, roughness: rough, clearcoat: 0.8, clearcoatRoughness: 0.18 });
}
