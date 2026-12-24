// The town, assembled at runtime from the Medieval Village MegaKit (CC0): every house is walls, corners, windows, doors, a
// round-tile roof with brick gables and a chimney, all instanced by piece so ~80 houses cost a few dozen draw calls.
// Snow settles on every roof and ledge (snowify). Each house gets a box collider; window glass glows at night.
import { CuboidCollider, RigidBody } from "@react-three/rapier";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { useMemo } from "react";
import * as THREE from "three";
import { useKit } from "./assets";
import { snowify } from "./snow";
import { HOUSES, PINES, height, type House } from "./world";
import { nightGlass } from "./sky";

const ROOFS = new Set(["4x4", "4x6", "4x8", "6x6", "6x8", "6x10", "8x8", "8x10"]);
/** kit walls face +z in three.js once exported; FACE flips if the exterior turns out to be the other side */
const FACE = 1;

type Place = { piece: string; m: THREE.Matrix4 };

function houseParts(h: House): Place[] {
  const out: Place[] = [];
  const base = new THREE.Matrix4().compose(new THREE.Vector3(h.x, height(h.x, h.z) - 0.05, h.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, h.yaw, 0)), new THREE.Vector3(1, 1, 1));
  const put = (piece: string, x: number, y: number, z: number, ry: number) => {
    out.push({ piece, m: base.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(1, 1, 1))) });
  };
  const R = (() => { let s = h.seed; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); })();
  const W = h.style === "brick" ? "Wall_UnevenBrick" : "Wall_Plaster";
  const corner = h.style === "brick" ? "Corner_Exterior_Brick" : "Corner_Exterior_Wood";
  const FH = 3; // floor height
  const sides: { cells: number; len: number; place: (i: number) => [number, number, number] }[] = [
    { cells: h.w / 2, len: h.w, place: (i) => [-h.w / 2 + 1 + i * 2, h.d / 2, 0] },               // front (+z)
    { cells: h.w / 2, len: h.w, place: (i) => [h.w / 2 - 1 - i * 2, -h.d / 2, Math.PI] },        // back
    { cells: h.d / 2, len: h.d, place: (i) => [h.w / 2, h.d / 2 - 1 - i * 2, Math.PI / 2] },      // right (+x)
    { cells: h.d / 2, len: h.d, place: (i) => [-h.w / 2, -h.d / 2 + 1 + i * 2, -Math.PI / 2] },  // left
  ];
  for (let f = 0; f < h.floors; f++) {
    sides.forEach((s, si) => {
      for (let i = 0; i < s.cells; i++) {
        const [x, z, ry] = s.place(i);
        let piece = `${W}_Straight`;
        const mid = i === Math.floor(s.cells / 2);
        if (si === 0 && f === 0 && mid) piece = `${W}_Door_Round`;
        else if (R() < 0.62) piece = R() < 0.6 ? `${W}_Window_Wide_Round` : `${W}_Window_Thin_Round`;
        else if (h.style === "plaster" && f > 0 && R() < 0.5) piece = "Wall_Plaster_WoodGrid";
        put(piece, x, f * FH, z, ry + (FACE < 0 ? Math.PI : 0));
        if (piece.includes("Window_Wide")) put("Window_Wide_Round1", x, f * FH, z, ry);
        if (piece.includes("Window_Thin")) put("Window_Thin_Round1", x, f * FH, z, ry);
        if (piece.includes("Door")) put("Door_1_Round", x - 0.53, f * FH, z, ry);
      }
    });
    for (const [cx, cz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) put(corner, (cx * h.w) / 2, f * FH, (cz * h.d) / 2, 0);
  }
  const top = h.floors * FH;
  const key = `${h.w}x${h.d}`;
  if (ROOFS.has(key)) {
    put(`Roof_RoundTiles_${key}`, 0, top, 0, 0);
    put(`Roof_Front_Brick${h.w}`, 0, top, h.d / 2, 0);
    put(`Roof_Front_Brick${h.w}`, 0, top, -h.d / 2, Math.PI);
  }
  if (h.chimney) put(R() < 0.5 ? "Prop_Chimney" : "Prop_Chimney2", h.w * 0.22, top, -h.d * 0.18, 0);
  return out;
}

/** collect every mesh of every kit piece, with its transform relative to the piece root */
function pieceMeshes(kit: THREE.Object3D) {
  const map: Record<string, { geo: THREE.BufferGeometry; mat: THREE.Material; local: THREE.Matrix4 }[]> = {};
  kit.updateMatrixWorld(true);
  for (const root of kit.children) {
    const inv = root.matrixWorld.clone().invert();
    const list: { geo: THREE.BufferGeometry; mat: THREE.Material; local: THREE.Matrix4 }[] = [];
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      list.push({ geo: m.geometry, mat: m.material as THREE.Material, local: inv.clone().multiply(m.matrixWorld) });
    });
    map[root.name] = list;
  }
  return map;
}

const prepared = new WeakSet<THREE.Material>();
function prep(mat: THREE.Material) {
  if (prepared.has(mat)) return mat;
  prepared.add(mat);
  const m = mat as THREE.MeshStandardMaterial;
  if (/Glass/i.test(m.name)) return nightGlass(m);
  m.envMapIntensity = 0.8;
  const leafy = /Leaves|Pine|Needle|Bush/i.test(m.name);
  return snowify(m, /RoundTiles|Roof/i.test(m.name) ? 1.2 : leafy ? 0.45 : 0.7, "kit");
}

/** Instanced pieces, chunked into map cells so whole cells are culled from the view and from the shadow pass. */
export function Instanced({ places, shadows = true, cell = 100 }: { places: Place[]; shadows?: boolean | ((p: THREE.Vector3) => boolean); cell?: number }) {
  const kit = useKit();
  const meshes = useMemo(() => {
    const pm = pieceMeshes(kit.scene);
    const groups: Record<string, { piece: string; mats: THREE.Matrix4[]; cast: boolean }> = {};
    const v = new THREE.Vector3();
    for (const p of places) {
      v.setFromMatrixPosition(p.m);
      const cast = typeof shadows === "function" ? shadows(v) : shadows;
      const k = `${p.piece}|${Math.floor(v.x / cell)}|${Math.floor(v.z / cell)}|${cast ? 1 : 0}`;
      (groups[k] ??= { piece: p.piece, mats: [], cast }).mats.push(p.m);
    }
    const out: THREE.InstancedMesh[] = [];
    for (const g of Object.values(groups)) {
      const parts = pm[g.piece];
      if (!parts) { console.warn("kit piece missing", g.piece); continue; }
      for (const part of parts) {
        const im = new THREE.InstancedMesh(part.geo, prep(part.mat), g.mats.length);
        g.mats.forEach((m, i) => im.setMatrixAt(i, m.clone().multiply(part.local)));
        im.castShadow = g.cast;
        im.receiveShadow = true;
        im.computeBoundingSphere();
        out.push(im);
      }
    }
    return out;
  }, [kit, places, shadows, cell]);
  return <>{meshes.map((m, i) => <primitive key={i} object={m} />)}</>;
}

const nearTown = (p: THREE.Vector3) => Math.hypot(p.x, p.z) < 85;

/** A plain float, non-indexed copy (position, normal, uv) of a possibly quantized (KHR_mesh_quantization) geometry. */
function floatGeometry(src: THREE.BufferGeometry) {
  const g = src.index ? src.toNonIndexed() : src;
  const out = new THREE.BufferGeometry();
  const n = g.attributes.position.count;
  for (const [name, size] of [["position", 3], ["normal", 3], ["uv", 2]] as const) {
    const a = g.attributes[name] as THREE.BufferAttribute | undefined;
    const arr = new Float32Array(n * size);
    if (a) for (let i = 0; i < n; i++) for (let k = 0; k < size; k++) arr[i * size + k] = a.getComponent(i, k);
    out.setAttribute(name, new THREE.BufferAttribute(arr, size));
  }
  if (!g.attributes.normal) out.computeVertexNormals();
  return out;
}

/** Static pieces merged into one geometry per material per map cell: the fewest draw calls for buildings that never move. */
export function Merged({ places, cell = 90 }: { places: Place[]; cell?: number }) {
  const kit = useKit();
  const meshes = useMemo(() => {
    const pm = pieceMeshes(kit.scene);
    const buckets = new Map<string, { mat: THREE.Material; geos: THREE.BufferGeometry[] }>();
    const v = new THREE.Vector3();
    for (const p of places) {
      const parts = pm[p.piece];
      if (!parts) { console.warn("kit piece missing", p.piece); continue; }
      v.setFromMatrixPosition(p.m);
      const ck = `${Math.floor(v.x / cell)}|${Math.floor(v.z / cell)}`;
      for (const part of parts) {
        const mat = prep(part.mat);
        const g = floatGeometry(part.geo);
        g.applyMatrix4(p.m.clone().multiply(part.local));
        const k = mat.uuid + "|" + ck;
        if (!buckets.has(k)) buckets.set(k, { mat, geos: [] });
        buckets.get(k)!.geos.push(g);
      }
    }
    const out: THREE.Mesh[] = [];
    for (const b of buckets.values()) {
      const merged = mergeGeometries(b.geos, false);
      b.geos.forEach((g) => g.dispose());
      if (!merged) continue;
      merged.computeBoundingSphere();
      const m = new THREE.Mesh(merged, b.mat);
      m.castShadow = true; m.receiveShadow = true;
      m.matrixAutoUpdate = false;
      out.push(m);
    }
    return out;
  }, [kit, places, cell]);
  return <>{meshes.map((m, i) => <primitive key={i} object={m} />)}</>;
}

export function Town() {
  const places = useMemo(() => HOUSES.flatMap(houseParts), []);
  const pines = useMemo(() => PINES.map((p) => ({
    piece: `Pine_${p.k + 1}`,
    m: new THREE.Matrix4().compose(new THREE.Vector3(p.x, height(p.x, p.z) - 0.1, p.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, p.x * 13.1 % 6.28, 0)), new THREE.Vector3(p.s * 1.6, p.s * 1.6, p.s * 1.6)),
  })), []);
  return (
    <>
      <Merged places={places} />
      <Instanced places={pines} shadows={nearTown} />
      <RigidBody type="fixed" colliders={false}>
        {HOUSES.map((h, i) => (
          <CuboidCollider key={i} args={[h.w / 2 + 0.1, h.floors * 1.5 + 1.5, h.d / 2 + 0.1]} position={[h.x, height(h.x, h.z) + h.floors * 1.5 + 1.5, h.z]} rotation={[0, h.yaw, 0]} />
        ))}
        {PINES.map((p, i) => <CuboidCollider key={"p" + i} args={[0.35 * p.s, 3, 0.35 * p.s]} position={[p.x, height(p.x, p.z) + 3, p.z]} />)}
      </RigidBody>
    </>
  );
}
export { houseParts, type Place };
