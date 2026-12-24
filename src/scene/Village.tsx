// The village: Blender geometry + Cycles lightmaps, procedural surfaces on top, and the props the director animates.
import { useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { KIND_OF, brass, glow, porcelain, villageMaterial } from "./materials";
import { quality } from "./quality";
import { fx } from "./fx";

const BASE = "/np/";
useGLTF.setDecoderPath("/draco/");

export type Layout = {
  anchors: Record<string, { p: [number, number, number]; yaw?: number }>;
  lamps: [number, number, number][]; windows: [number, number, number][];
  plots: { p: [number, number, number]; yaw: number }[]; doors: { p: [number, number, number]; yaw: number; day: number }[];
  pines: { p: [number, number, number]; h: number }[]; obstacles: { c: [number, number, number]; r: number }[];
};

function bitmapTex(url: string, size?: number) {
  const t = new THREE.Texture();
  t.flipY = false;
  fetch(url)
    .then((r) => r.blob())
    .then((b) => createImageBitmap(b, { imageOrientation: "none", premultiplyAlpha: "none", colorSpaceConversion: "none", ...(size ? { resizeWidth: size, resizeHeight: size, resizeQuality: "high" as const } : {}) }))
    .then((bm) => { t.image = bm; t.needsUpdate = true; });
  return t;
}
function repTex(url: string) {
  const t = new THREE.Texture();
  t.flipY = false;
  fetch(url).then((r) => r.blob()).then((b) => createImageBitmap(b, { imageOrientation: "flipY" })).then((bm) => { t.image = bm; t.needsUpdate = true; });
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = quality.aniso;
  return t;
}

/** Props by name (prop_bell, prop_sleigh, …), detached from the scene: the director places clones. */
export const PROPS: Record<string, THREE.Object3D> = {};

// shared emissive materials the director drives (the furnace roars on a burn, the cave flickers when Krampus comes out)
export const EMIT = {
  win: glow(0xffaa5c, 4.2),
  fire: glow(0xff6a1e, 9),
  lamp: glow(0xffc887, 7),
  cave: glow(0x5ff08a, 2.5),
};

export function Village({ scales, onReady }: { scales: Record<string, number>; onReady: () => void }) {
  const gltf = useGLTF(BASE + "village.glb");
  const tex = useMemo(() => ({ plaster: repTex("/tex/plastered_wall_04_Diffuse.jpg"), wood: repTex("/tex/smoked_walnut_veneer_Diffuse.jpg") }), []);

  useEffect(() => {
    const lms: Record<string, THREE.Texture> = {};
    const lm = (g: string) => {
      if (!lms[g]) {
        const t = bitmapTex(`${BASE}lm_${g}.webp`, quality.lightmapSize < 4096 && g === "village" ? quality.lightmapSize : undefined);
        t.colorSpace = THREE.SRGBColorSpace;
        t.channel = 0;
        t.anisotropy = Math.min(4, quality.aniso);
        lms[g] = t;
      }
      return lms[g];
    };
    const cache: Record<string, THREE.Material> = {};
    const shared: Record<string, THREE.Material> = {
      M_brass: brass(0.26),
      M_win: EMIT.win, M_fire: EMIT.fire, M_lamp: EMIT.lamp, M_cave: EMIT.cave,
      P_red: porcelain(0x7a0d0d, 0.4), P_fur: porcelain(0xeeeae2, 0.7), P_skin: porcelain(0xe0a588, 0.5), P_green: porcelain(0x123d22, 0.45),
      P_black: porcelain(0x0b0a09, 0.35), P_horn: porcelain(0x5a4a36, 0.5), P_furdark: porcelain(0x2a1d14, 0.85),
      P_paper: porcelain(0x7d0f12, 0.32), P_ribbon: brass(0.22, 1.05), P_coal: porcelain(0x111111, 0.7),
    };
    const props: THREE.Object3D[] = [];
    gltf.scene.traverse((o) => {
      if (o.name.startsWith("prop_") && o.parent === gltf.scene) props.push(o);
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      let top: THREE.Object3D = mesh;
      while (top.parent && top.parent !== gltf.scene) top = top.parent;
      const group = ["plinth", "village", "ground"].find((g) => top.name.startsWith(g)) ?? null;
      const mname = ((mesh.material as THREE.Material).name || "").replace(/\.\d+$/, "");
      let m: THREE.Material | undefined = shared[mname];
      if (!m && KIND_OF[mname]) {
        const k = KIND_OF[mname];
        const key = k + "|" + (group ?? "-");
        m = cache[key] ??= villageMaterial(k, group ? lm(group) : undefined, (group ? scales[group] : 1) ?? 1, tex);
      }
      if (m) mesh.material = m;
      if (group) { mesh.matrixAutoUpdate = false; mesh.updateMatrix(); }
    });
    for (const p of props) {
      p.removeFromParent();
      p.traverse((c) => { const m = c as THREE.Mesh; if (m.isMesh) { m.castShadow = false; } });
      PROPS[p.name.replace(/\.\d+$/, "")] = p;
    }
    gltf.scene.updateMatrixWorld(true);
    onReady();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gltf]);

  // the furnace mouth breathes with the burns of the last hour; a burn makes it roar (fx.fire is set by the director)
  useFrame((_, dt) => {
    fx.fireNow += (fx.fireTarget() - fx.fireNow) * Math.min(1, dt * 3);
    const flick = 0.85 + 0.15 * Math.sin(performance.now() * 0.013) * Math.sin(performance.now() * 0.0071);
    (EMIT.fire.color as THREE.Color).setRGB(1.0, 0.42, 0.12).multiplyScalar(fx.fireNow * flick);
    (EMIT.cave.color as THREE.Color).setRGB(0.37, 0.94, 0.54).multiplyScalar(fx.caveNow);
    fx.caveNow += (fx.caveTarget - fx.caveNow) * Math.min(1, dt * 4);
  });

  return <primitive object={gltf.scene} />;
}
