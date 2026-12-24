// The ground: one displaced mesh (snow, with cobbled streets blended in by a street mask), a heightfield collider,
// the frozen lake (glossy ice, its own collider) and a ring of distant mountains.
import { HeightfieldCollider, RigidBody, CuboidCollider } from "@react-three/rapier";
import { useMemo } from "react";
import * as THREE from "three";
import { pbr } from "./assets";
import { LAKE, height, onStreet } from "./world";

const SIZE = 340, SEG = 170;

export function Terrain() {
  const { geo, heights } = useMemo(() => {
    const g = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
    g.rotateX(-Math.PI / 2);
    const p = g.attributes.position as THREE.BufferAttribute;
    const street = new Float32Array(p.count);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      p.setY(i, height(x, z));
      street[i] = onStreet(x, z);
    }
    g.setAttribute("aStreet", new THREE.BufferAttribute(street, 1));
    g.computeVertexNormals();
    // rapier heightfield: (SEG+1)^2 samples, column-major (x outer), scaled to SIZE
    const hs: number[] = [];
    for (let ix = 0; ix <= SEG; ix++) for (let iz = 0; iz <= SEG; iz++) hs.push(height(-SIZE / 2 + (ix / SEG) * SIZE, -SIZE / 2 + (iz / SEG) * SIZE));
    return { geo: g, heights: hs };
  }, []);

  const mat = useMemo(() => {
    const snow = pbr("snow", 1), cob = pbr("cobble", 1);
    const m = new THREE.MeshStandardMaterial({ map: snow.map, normalMap: snow.normalMap, roughnessMap: snow.arm, roughness: 1, metalness: 0 });
    m.normalScale.set(0.8, 0.8);
    m.onBeforeCompile = (sh) => {
      sh.uniforms.tCob = { value: cob.map };
      sh.uniforms.tCobN = { value: cob.normalMap };
      sh.uniforms.tCobA = { value: cob.arm };
      sh.vertexShader = sh.vertexShader
        .replace("#include <common>", "#include <common>\nattribute float aStreet; varying float vStreet; varying vec3 vTP;")
        .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvStreet = aStreet; vTP = (modelMatrix * vec4(transformed,1.0)).xyz;");
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", `#include <common>
          varying float vStreet; varying vec3 vTP; uniform sampler2D tCob; uniform sampler2D tCobN; uniform sampler2D tCobA;
          float tHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          float tNoise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.0-2.0*f);
            return mix(mix(tHash(i), tHash(i+vec2(1,0)), u.x), mix(tHash(i+vec2(0,1)), tHash(i+vec2(1,1)), u.x), u.y); }`)
        // world-space tiling: snow every 3.5 m, cobbles every 2.5 m; trodden snow lingers in the joints and edges
        .replace("#include <map_fragment>", `
          vec2 suv = vTP.xz / 3.5, cuv = vTP.xz / 1.7;
          vec4 sc = texture2D(map, suv);
          vec4 cc = texture2D(tCob, cuv);
          float edge = tNoise(vTP.xz * 0.35) * 0.5 + tNoise(vTP.xz * 1.7) * 0.5;
          float k = smoothstep(0.35, 0.75, vStreet + (edge - 0.5) * 0.5);
          float slush = smoothstep(0.35, 0.8, (1.0 - cc.r * 1.4) + edge * 0.3);
          vec3 cob = mix(cc.rgb * vec3(0.78, 0.8, 0.86), vec3(0.84, 0.87, 0.93), slush * 0.85);
          vec4 sampledDiffuseColor = vec4(mix(sc.rgb * vec3(0.96, 0.98, 1.03), cob, k), 1.0);
          diffuseColor *= sampledDiffuseColor;
          float vK = k;`)
        .replace("#include <normal_fragment_maps>", `
          vec3 mapN = mix(texture2D(normalMap, suv).xyz, texture2D(tCobN, cuv).xyz, vK) * 2.0 - 1.0;
          mapN.xy *= normalScale;
          normal = normalize(tbn * mapN);`)
        .replace("#include <roughnessmap_fragment>", `float roughnessFactor = mix(texture2D(roughnessMap, suv).g * 0.9, texture2D(tCobA, cuv).g * 0.85, vK);`);
    };
    return m;
  }, []);

  const ice = useMemo(() => new THREE.MeshPhysicalMaterial({ color: 0xb9cfe0, roughness: 0.08, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.2 }), []);
  const mountains = useMemo(() => {
    const g = new THREE.ConeGeometry(1, 1, 7, 1);
    const R = (k: number) => Math.abs(Math.sin(k * 12.9898) * 43758.5453) % 1;
    return Array.from({ length: 26 }, (_, i) => {
      const a = (i / 26) * Math.PI * 2 + R(i) * 0.2;
      const r = 290 + R(i + 3) * 60;
      return { p: [Math.cos(a) * r, -5, Math.sin(a) * r] as [number, number, number], s: [70 + R(i + 1) * 60, 80 + R(i + 2) * 90, 70 + R(i + 4) * 60] as [number, number, number], g };
    });
  }, []);
  const mtnMat = useMemo(() => new THREE.MeshStandardMaterial({ color: 0xdfe6ef, roughness: 0.95, flatShading: true }), []);

  return (
    <>
      <RigidBody type="fixed" colliders={false}>
        <HeightfieldCollider args={[SEG, SEG, heights, { x: SIZE, y: 1, z: SIZE }]} friction={0.9} />
      </RigidBody>
      <mesh geometry={geo} material={mat} receiveShadow />
      <mesh position={[LAKE.x, -0.35, LAKE.z]} rotation={[-Math.PI / 2, 0, 0]} scale={[LAKE.rx, LAKE.rz, 1]} material={ice} receiveShadow>
        <circleGeometry args={[1, 64]} />
      </mesh>
      <RigidBody type="fixed" colliders={false} position={[LAKE.x, -0.45, LAKE.z]}>
        <CuboidCollider args={[LAKE.rx * 0.9, 0.1, LAKE.rz * 0.9]} friction={0.02} />
      </RigidBody>
      {mountains.map((m, i) => <mesh key={i} geometry={m.g} material={mtnMat} position={m.p} scale={m.s} />)}
    </>
  );
}
