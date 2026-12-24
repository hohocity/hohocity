import {LightCue} from "./LocalLights";
// The giant tree at the heart of the square: ~700 snow-tipped branches, one ornament per token in the sack (its logo
// on a lacquered bauble, sized by its weight), and one light per SACK holder spiralling to the star.
import { useFrame } from "@react-three/fiber";
import { CylinderCollider, RigidBody } from "@react-three/rapier";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { useStore, type Leg } from "../data";
import { makeFir, topper } from "./Fir";
import { clock } from "./sky";
import { height } from "./world";
import { fx } from "./Town3";

export const fxs = fx;
export const STALL_POS: Record<string, THREE.Vector3> = {};
const imgUrl = (u?: string) => (!u ? "" : /^(127\.0\.0\.1|localhost)$/.test(location.hostname) ? `https://hohocity.xyz/api/img?u=${encodeURIComponent(u)}` : `/api/img?u=${encodeURIComponent(u)}`);
function useMat(fn: () => THREE.Material) { return useMemo(fn, []); }

function Tree() {
  const st = useStore((s) => s.state);
  const pine=useMemo(makeFir,[]);
  const starGeo=useMemo(topper,[]);
  const legs = useMemo(() => (st?.legs ?? []).filter((l) => !l.reward).sort((a, b) => b.w - a.w), [st?.legs]);
  const holders = st?.sack?.holders ?? 0;
  const lightRef = useRef<THREE.InstancedMesh>(null);
  const lightMat = useMat(() => new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.8, 0.5).multiplyScalar(6), toneMapped: false }));
  const N = 900;
  useEffect(() => {
    const m = lightRef.current; if (!m) return;
    const d = new THREE.Object3D();
    for (let i = 0; i < N; i++) {
      const t = (i*.61803398875)%1, y = 1.65 + t * 17.65, a = t * 29 * Math.PI, r = (1 - t) * 6.39 + .35;
      d.position.set(Math.sin(a) * r, y, Math.cos(a) * r); d.updateMatrix(); m.setMatrixAt(i, d.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
    m.boundingSphere=new THREE.Sphere(new THREE.Vector3(0,10,0),12);
  }, []);
  // one light per SACK holder; before the sack exists, one per 100 holders of the basket so the tree is never a lie
  const basketHolders = (st?.legs ?? []).reduce((x, l) => x + (l.holders ?? 0), 0);
  const count = holders > 0 ? holders : Math.round(basketHolders / 100);
  useEffect(() => { if (lightRef.current) lightRef.current.count = Math.min(N, count); }, [count]);
  useFrame((s) => { (lightMat as THREE.MeshBasicMaterial).color.setRGB(1, 0.8, 0.5).multiplyScalar((2 + clock.night * 5) * (0.85 + 0.15 * Math.sin(s.clock.elapsedTime * 2))); });
  const star = useMat(() => new THREE.MeshStandardMaterial({ color: 0xffd98a, emissive: 0xffc860, emissiveIntensity: 3, metalness: 1, roughness: 0.2 }));
  return (
    <group position={[0, height(0, 0) + 0.55, 0]}>
      <primitive object={pine} />
      <instancedMesh ref={lightRef} args={[undefined, undefined, N]} material={lightMat}><sphereGeometry args={[0.07, 5, 4]} /></instancedMesh>
      {legs.map((l, i) => <Ornament key={l.a} leg={l} i={i} n={legs.length} />)}
      <mesh material={star} position={[0, 20.4, 0]}><primitive attach="geometry" object={starGeo} /></mesh>
      <LightCue position={[0, 5, 3]} color={0xffb36b} intensity={24} distance={13} decay={2} />
      <RigidBody type="fixed" colliders={false}><CylinderCollider args={[3, 3]} position={[0, 3, 0]} /></RigidBody>
    </group>
  );
}

export const ORNAMENTS: Record<string, THREE.Vector3> = {};
function Ornament({ leg, i, n }: { leg: Leg; i: number; n: number }) {
  const [tex, setTex] = useState<THREE.Texture | null>(null);
  useEffect(() => {
    if (!leg.img) return;
    const im = new Image(); im.crossOrigin = "anonymous";
    im.onload = () => {
      const c = document.createElement("canvas"); c.width = 512; c.height = 256;
      const g = c.getContext("2d")!; g.fillStyle = "#7a0f14"; g.fillRect(0, 0, 512, 256);
      g.save(); g.beginPath(); g.arc(128, 128, 100, 0, Math.PI * 2); g.clip(); g.drawImage(im, 28, 28, 200, 200); g.restore();
      g.strokeStyle = "#d6b26a"; g.lineWidth = 10; g.beginPath(); g.arc(128, 128, 104, 0, Math.PI * 2); g.stroke();
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; setTex(t);
    };
    im.src = imgUrl(leg.img);
  }, [leg.img]);
  const mat = useMemo(() => new THREE.MeshPhysicalMaterial({ color: 0x7a0f14, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.05 }), []);
  useEffect(() => { if (tex) { mat.map = tex; mat.color.set(0xffffff); mat.needsUpdate = true; } }, [tex, mat]);
  const y = 3.2 + (i / Math.max(1, n - 1)) * 12.8, a = i * 2.399 + 0.5, r = 6.6 * Math.pow(Math.max(0, 1 - (y - 1.2) / 18.3), 1.05) + 0.25 + 0.3;
  const p = new THREE.Vector3(Math.sin(a) * r, y, Math.cos(a) * r);
  ORNAMENTS[leg.a] = p.clone().add(new THREE.Vector3(0, height(0, 0) + 0.55, 0));
  const rad = 0.3 + (leg.w / 30) * 0.25;
  return <mesh position={p} rotation={[0, a - Math.PI / 2, 0]} material={mat} castShadow><sphereGeometry args={[rad, 32, 20]} /></mesh>;
}


export function Landmarks() { return <Tree />; }
