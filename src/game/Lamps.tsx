// Street lamps (Poly Haven street_lamp_01, CC0) along every street and round the square, instanced. Their glass glows
// after dusk, and a small pool of real point lights hops to the lamps nearest the player, so the snow around you is lit.
import { useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { CylinderCollider, RigidBody } from "@react-three/rapier";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { clock } from "./sky";
import { live } from "./state";
import { LAMPS, height } from "./world";

const POOL = 8;
const LAMP_H = 4.2;

export function Lamps() {
  const g = useGLTF("/ph/models/street_lamp_01/street_lamp_01.gltf");
  const { meshes, heads } = useMemo(() => {
    g.scene.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(g.scene);
    const s = LAMP_H / (box.max.y - box.min.y);
    const out: THREE.InstancedMesh[] = [];
    const heads: THREE.Vector3[] = [];
    const mats = LAMPS.map(([x, z]) => new THREE.Matrix4().compose(new THREE.Vector3(x, height(x, z) - box.min.y * s, z), new THREE.Quaternion(), new THREE.Vector3(s, s, s)));
    LAMPS.forEach(([x, z]) => heads.push(new THREE.Vector3(x, height(x, z) + LAMP_H * 0.86, z)));
    g.scene.traverse((o) => {
      const m = o as THREE.Mesh; if (!m.isMesh) return;
      const mat = (m.material as THREE.MeshStandardMaterial).clone();
      if (/glass|bulb/i.test(mat.name)) { mat.transparent = false; mat.opacity = 1; mat.emissive = new THREE.Color(1, 0.72, 0.4); mat.userData.glow = true; }
      const im = new THREE.InstancedMesh(m.geometry, mat, mats.length);
      mats.forEach((M, i) => im.setMatrixAt(i, M.clone().multiply(m.matrixWorld)));
      im.castShadow = true; im.receiveShadow = true; im.computeBoundingSphere();
      out.push(im);
    });
    return { meshes: out, heads };
  }, [g]);
  // a soft glowing globe on every lamp (the model's own glass glows too where it has one)
  const globe = useMemo(() => new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.75, 0.45), toneMapped: false }), []);
  const globes = useRef<THREE.InstancedMesh>(null);
  useMemo(() => setTimeout(() => {
    const im = globes.current; if (!im) return;
    const d = new THREE.Object3D();
    heads.forEach((h, i) => { d.position.copy(h); d.updateMatrix(); im.setMatrixAt(i, d.matrix); });
    im.instanceMatrix.needsUpdate = true;
  }), [heads]);
  const lights = useRef<(THREE.PointLight | null)[]>([]);
  useFrame(() => {
    const on = THREE.MathUtils.smoothstep(clock.night, 0.15, 0.6);
    globe.color.setRGB(1, 0.75, 0.45).multiplyScalar(0.4 + on * 6);
    for (const m of meshes) { const mat = m.material as THREE.MeshStandardMaterial; if (mat.userData.glow) mat.emissiveIntensity = on * 4; }
    // the lamps nearest the player get the real lights
    const p = live.player;
    const near = heads.map((h, i) => [i, (h.x - p.x) ** 2 + (h.z - p.z) ** 2] as const).sort((a, b) => a[1] - b[1]).slice(0, POOL);
    near.forEach(([i], k) => { const l = lights.current[k]; if (l) { l.position.copy(heads[i]).y -= 0.4; l.intensity = on * 22; } });
  });
  return (
    <>
      {meshes.map((m, i) => <primitive key={i} object={m} />)}
      {Array.from({ length: POOL }, (_, k) => <pointLight key={k} ref={(l) => { lights.current[k] = l; }} color={0xffb46a} distance={13} decay={1.6} intensity={0} />)}
      <RigidBody type="fixed" colliders={false}>
        {LAMPS.map(([x, z], i) => <CylinderCollider key={i} args={[LAMP_H / 2, 0.15]} position={[x, height(x, z) + LAMP_H / 2, z]} />)}
      </RigidBody>
    </>
  );
}
