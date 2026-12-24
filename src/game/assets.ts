import {streamTexture} from "./textureStream";
// Asset loading: the cast (skinned GLBs sharing one rig), the animation library, the town kit and Poly Haven textures.
import { useTexture } from "@react-three/drei";
import { useGLTF } from "./gltf";
import { useMemo } from "react";
import * as THREE from "three";
import { clone as skClone } from "three/examples/jsm/utils/SkeletonUtils.js";

useGLTF.setDecoderPath("/draco/");

import roles from "./cast.json";
export const CAST = roles as CastName[];
export type CastName = "santa"|"elf"|"elf2"|"man"|"man2"|"woman"|"woman2"|"kid"|"krampus"|"warden"|"tailor"|"guide";

import {skateCycle} from "./skate";
let skating:THREE.AnimationClip|undefined;
export function useAnims() {
  const g = useGLTF("/game/anims.glb");
  return useMemo(() => {
    const m: Record<string, THREE.AnimationClip> = {};
    for (const c of g.animations) {
      // keep bone rotations (+ the pelvis height); drop other position/scale tracks so every body size plays the same clip
      c.tracks = c.tracks.filter((t) => (t.name.endsWith(".quaternion") && !/^(index|middle|ring|pinky|thumb|ball_leaf)_/.test(t.name)) || t.name === "pelvis.position");
      m[c.name] = c;
    }
    m.Skate_Loop=skating??=skateCycle(m.Walk_Loop);
    return m;
  }, [g]);
}

// A shared, optional index stream for characters beyond the square.
const distant=new Map<CastName,{vertices:number;full:number;index:THREE.BufferAttribute}>();
const reduced=new WeakMap<THREE.BufferGeometry,THREE.BufferGeometry>();
fetch("/game/chars/distance.bin").then(r=>r.arrayBuffer()).then(bytes=>{
  const data=new DataView(bytes);
  let off=0;
  for(const name of CAST){
    const vertices=data.getUint32(off,true), full=data.getUint32(off+4,true), count=data.getUint32(off+8,true);
    off+=12;
    const index=new THREE.BufferAttribute(new Uint16Array(bytes,off,count),1);
    distant.set(name,{vertices,full,index});
    off+=count*2;
  }
}).catch(()=>{ /* Retain full meshes when the optional stream is unavailable. */ });
export function distanceModel(name:CastName,full:THREE.BufferGeometry){
  const stream=distant.get(name);
  if(!stream || stream.vertices!==full.attributes.position.count || stream.full!==full.index?.count)return full;
  let g=reduced.get(full);
  if(!g){
    g=new THREE.BufferGeometry();
    for(const k in full.attributes)g.setAttribute(k,full.attributes[k]);
    g.setIndex(stream.index);
    reduced.set(full,g);
  }
  return g;
}

// Jacket dyes share the original albedo, roughness, normal and skin maps.
// Keep faces and shoes outside the dye region using rest-pose height.
const wardrobe=new WeakMap<THREE.MeshStandardMaterial,Map<string,THREE.MeshStandardMaterial>>();
function cloth(source:THREE.MeshStandardMaterial,coat:string,mesh:THREE.SkinnedMesh){
  let variants=wardrobe.get(source);
  if(!variants)wardrobe.set(source,variants=new Map());
  const cached=variants.get(coat);
  if(cached)return cached;
  const mat=source.clone();
  const geo=mesh.geometry;
  if(!geo.getAttribute("sleeve")){
    // Height alone tints fingers when the arms are down. Mask out the
    // hands and neck using the actual bind weights, including the cuffs.
    const joints=mesh.skeleton.bones.map(b=>/^(hand|middle|neck|Head|face|crown)/.test(b.name));
    const {skinIndex:index,skinWeight:weight}=geo.attributes;
    const sleeve=new Float32Array(index.count);
    for(let i=0;i<index.count;i++){
      let protect=0;
      for(let j=0;j<4;j++)if(joints[index.getComponent(i,j)])protect+=weight.getComponent(i,j);
      sleeve[i]=1-THREE.MathUtils.smoothstep(protect,.025,.3);
    }
    geo.setAttribute("sleeve",new THREE.BufferAttribute(sleeve,1));
  }
  geo.computeBoundingBox();
  const box=geo.boundingBox!;
  const h=box.max.y-box.min.y;
  mat.onBeforeCompile=sh=>{
    sh.uniforms.dye={value:new THREE.Color(coat)};
    sh.uniforms.rangeY={value:new THREE.Vector2(box.min.y,1/h)};
    sh.vertexShader="attribute float sleeve;varying float dressY,coatMask;uniform vec2 rangeY;\n"+sh.vertexShader.replace("#include <begin_vertex>","#include <begin_vertex>\ncoatMask=sleeve;dressY=(position.y-rangeY.x)*rangeY.y;");
    sh.fragmentShader="varying float dressY,coatMask;uniform vec3 dye;\n"+sh.fragmentShader.replace("#include <map_fragment>",`#include <map_fragment>
      float jacket=smoothstep(.404,.446,dressY)*(1.-smoothstep(.785,.83,dressY));
      vec3 base=diffuseColor.rgb;
      float skin=smoothstep(.07,.29,base.r)*smoothstep(.016,.095,base.r-base.g)*smoothstep(.28,.51,base.g/max(.001,base.r));
      float lum=dot(base,vec3(.299,.587,.114));
      diffuseColor.rgb=mix(base,lum*(.15+dye*2.25),jacket*coatMask*(1.-skin)*.89);
    `);
  };
  mat.customProgramCacheKey=()=>"winter-coat";
  variants.set(coat,mat);
  return mat;
}

/** A fresh, independently animatable copy of a character. */
export function useCharacter(name: CastName,coat?:string) {
  const g = useGLTF(`/game/chars/${name}.glb`);
  return useMemo(() => {
    const o = skClone(g.scene) as THREE.Group;
    o.traverse((c) => {
      const m = c as THREE.Mesh;
      if (m.isMesh) {
        m.castShadow = true;
        m.receiveShadow = true;
        m.frustumCulled = false; // skinned bounds lag behind the animation
        const mat = m.material as THREE.MeshStandardMaterial;
        if (mat && "envMapIntensity" in mat) mat.envMapIntensity = 0.9;
        if(coat)m.material=cloth(mat,coat,m as THREE.SkinnedMesh);
      }
    });
    return o;
  }, [g,coat]);
}
export const charUrl = (n: string) => `/game/chars/${n}.glb`;

export function useKit() {
  return useGLTF("/game/kit.glb");
}

function tex(url: string, srgb: boolean, repeat: number) {
  const t = streamTexture(url);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 8;
  return t;
}
const cache: Record<string, { map: THREE.Texture; normalMap: THREE.Texture; arm: THREE.Texture }> = {};
/** a Poly Haven PBR set (diffuse, GL normal, AO/rough/metal packed) */
export function pbr(name: string, repeat = 1) {
  const k = name + repeat;
  // Fetch a map when a material first asks for it. Several surfaces use the colour alone.
  return (cache[k] ??= (() => {
    const made: Record<string, THREE.Texture> = {};
    const lazy = (file: string, srgb: boolean) => (made[file] ??= tex(`/ph/tex/${name}_${file}.webp`, srgb, repeat));
    return {
      get map() { return lazy("diff", true); },
      get normalMap() { return lazy("nor_gl", false); },
      get arm() { return lazy("arm", false); },
    };
  })());
}
export { useTexture };
