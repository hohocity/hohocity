// The giant tree is the SACK share: one ornament per token inside, sized by its weight in the recipe and carrying the
// token's real logo; one light per SACK holder; one present underneath per cent of rewards a share has collected.
// Holder hill: one lit cottage per SACK holder (largest first), and the visitor's own house once they enter a wallet.
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { get, useStore, type Leg } from "../data";
import { brass, glow, porcelain } from "./materials";
import { fx } from "./fx";
import { reducedMotion } from "./quality";
import { PROPS, type Layout } from "./Village";

export const imgUrl = (u?: string) => (!u ? "" : location.hostname === "127.0.0.1" || location.hostname === "localhost" ? u : `/api/img?u=${encodeURIComponent(u)}`);

/** where a height on the giant tree's cone puts its surface (matches blender pine(): h=14, radius 0.34h tapering) */
function coneR(y: number) {
  const f = Math.min(1, Math.max(0, (y / 14 - 0.16) / 0.72));
  return 14 * 0.34 * (1 - f * 0.82) * 0.86;
}

/** ornament positions for the basket legs (largest weight lowest and to the front), shared with the director */
export const ORNAMENTS: Record<string, THREE.Vector3> = {};

function Ornament({ leg, pos, r }: { leg: Leg; pos: THREE.Vector3; r: number }) {
  const [tex, setTex] = useState<THREE.Texture | null>(null);
  useEffect(() => {
    if (!leg.img) return;
    let gone = false;
    const im = new Image();
    im.crossOrigin = "anonymous";
    im.onload = () => {
      if (gone) return;
      // a square logo wrapped round the front half of the ball; the back stays glossy red-gold
      const c = document.createElement("canvas");
      c.width = 512; c.height = 256;
      const g = c.getContext("2d")!;
      g.fillStyle = "#6b0d10"; g.fillRect(0, 0, 512, 256);
      g.save(); g.beginPath(); g.arc(128, 128, 104, 0, Math.PI * 2); g.clip();
      g.drawImage(im, 24, 24, 208, 208); g.restore();
      g.strokeStyle = "#d6b26a"; g.lineWidth = 8; g.beginPath(); g.arc(128, 128, 106, 0, Math.PI * 2); g.stroke();
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
      setTex(t);
    };
    im.src = imgUrl(leg.img);
    return () => { gone = true; };
  }, [leg.img]);
  const mat = useMemo(() => { const m = porcelain(0x6b0d10, 0.25); m.clearcoat = 1; m.clearcoatRoughness = 0.06; return m; }, []);
  useEffect(() => { if (tex) { mat.map = tex; mat.color.set(0xffffff); mat.needsUpdate = true; } }, [tex, mat]);
  const cap = useMemo(() => brass(0.25), []);
  // face the logo outward from the trunk
  const yaw = Math.atan2(pos.x, pos.z) - Math.PI / 2;
  return (
    <group position={pos} rotation={[0, yaw, 0]}>
      <mesh material={mat}><sphereGeometry args={[r, 32, 20]} /></mesh>
      <mesh material={cap} position={[0, r * 1.02, 0]}><cylinderGeometry args={[r * 0.22, r * 0.26, r * 0.25, 16]} /></mesh>
    </group>
  );
}

export function Tree() {
  const st = useStore((s) => s.state);
  const legs = useMemo(() => (st?.legs ?? []).filter((l) => !l.reward).sort((a, b) => b.w - a.w), [st?.legs?.length]);
  const placed = useMemo(() => legs.map((leg, i) => {
    const y = 2.6 + (i / Math.max(1, legs.length - 1)) * 8.4;
    const a = i * 2.399 + 0.3;
    const r = coneR(y) + 0.12;
    const p = new THREE.Vector3(Math.sin(a) * r, y, Math.cos(a) * r);
    ORNAMENTS[leg.a] = p;
    return { leg, p, r: 0.28 + (leg.w / 16) * 0.42 };
  }), [legs]);

  // lights: one per SACK holder, wound round the cone
  const holders = st?.sack?.holders ?? 0;
  const lights = useRef<THREE.InstancedMesh>(null);
  const MAXL = 800;
  const lightMat = useMemo(() => glow(0xffd29a, 6), []);
  useEffect(() => {
    const m = lights.current; if (!m) return;
    const d = new THREE.Object3D();
    for (let i = 0; i < MAXL; i++) {
      const t = (i + 0.5) / MAXL;
      const y = 2.2 + t * 10.8;
      const a = t * 60 * Math.PI + i * 0.37;
      const r = coneR(y) + 0.05;
      d.position.set(Math.sin(a) * r, y, Math.cos(a) * r);
      d.scale.setScalar(1);
      d.updateMatrix();
      m.setMatrixAt(i, d.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
  }, []);
  useEffect(() => { if (lights.current) lights.current.count = Math.min(MAXL, holders); }, [holders]);
  useFrame((s) => {
    if (reducedMotion) return;
    const k = 4 + Math.sin(s.clock.elapsedTime * 1.7) * 1.2;
    (lightMat.color as THREE.Color).setRGB(1.0, 0.82, 0.6).multiplyScalar(k);
  });

  // presents: one per cent of rewards a share has collected (from the composites API), plus the ones the director drops
  const rewardsUsd = (st?.sack?.rewardsInside ?? []).reduce((x, r) => x + (r.usd ?? 0), 0);
  const presents = Math.min(60, Math.floor(rewardsUsd / 0.01));
  const gifts = useRef<THREE.Group>(null);
  useEffect(() => { fx.presents = presents; }, [presents]);
  const giftSlots = useMemo(() => Array.from({ length: 60 }, (_, i) => {
    const a = i * 2.399, r = 2.0 + (i % 3) * 0.45 + Math.random() * 0.2;
    return { p: new THREE.Vector3(Math.sin(a) * r, 0.42 + Math.floor(i / 24) * 0.5, Math.cos(a) * r), s: 0.35 + Math.random() * 0.25, rot: Math.random() * Math.PI };
  }), []);
  const [shown, setShown] = useState(0);
  useFrame(() => { if (fx.presents !== shown) setShown(fx.presents); });

  const gift = PROPS.prop_gift;
  return (
    <group>
      {placed.map((o) => <Ornament key={o.leg.a} leg={o.leg} pos={o.p} r={o.r} />)}
      <instancedMesh ref={lights} args={[undefined, undefined, MAXL]} material={lightMat} frustumCulled={false}>
        <sphereGeometry args={[0.045, 8, 6]} />
      </instancedMesh>
      <group ref={gifts}>
        {gift && giftSlots.slice(0, Math.max(0, shown)).map((g, i) => (
          <primitive key={i} object={gift.clone()} position={g.p} scale={g.s} rotation={[0, g.rot, 0]} />
        ))}
      </group>
    </group>
  );
}

// ------------------------------------------------------------------ holder hill
function cottage() {
  const g = new THREE.Group();
  const wall = porcelain(0xd9ccb4, 0.6), roof = porcelain(0x2a2422, 0.5), snow = porcelain(0xf3f5f9, 0.8);
  const win = glow(0xffb36b, 4);
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.8, 0.9), wall); body.position.y = 0.4; g.add(body);
  const shape = new THREE.Shape([new THREE.Vector2(-0.7, 0), new THREE.Vector2(0.7, 0), new THREE.Vector2(0, 0.6)]);
  const rg = new THREE.ExtrudeGeometry(shape, { depth: 1.1, bevelEnabled: false }); rg.translate(0, 0.8, -0.55);
  const r = new THREE.Mesh(rg, roof); g.add(r);
  const sg = new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(-0.66, 0.05), new THREE.Vector2(0.66, 0.05), new THREE.Vector2(0, 0.62)]), { depth: 1.0, bevelEnabled: false });
  sg.translate(0, 0.83, -0.5); g.add(new THREE.Mesh(sg, snow));
  for (const x of [-0.28, 0.28]) { const w = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.26), win); w.position.set(x, 0.45, 0.452); g.add(w); }
  const door = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.4), porcelain(0x3a2516, 0.5)); door.position.set(0, 0.2, 0.452); g.add(door);
  return { g, win };
}

export function Hill({ layout }: { layout: Layout }) {
  const st = useStore((s) => s.state);
  const wallet = useStore((s) => s.wallet);
  const holders = (st?.sackHolders ?? []).filter((h) => h.label !== "pools" && h.label !== "locked");
  const plots = layout.plots;
  const mine = wallet ? holders.findIndex((h) => h.address === wallet.toLowerCase()) : -1;
  const list = holders.slice(0, plots.length);
  // the visitor's house: their rank's plot if they hold SACK, else the next free plot (dark until they hold)
  const visitorPlot = wallet ? (mine >= 0 && mine < plots.length ? mine : Math.min(list.length, plots.length - 1)) : -1;
  const houses = useMemo(() => plots.map(() => cottage()), [plots]);
  useEffect(() => { (window as unknown as { __visitorPlot: number }).__visitorPlot = visitorPlot; }, [visitorPlot]);
  return (
    <group>
      {plots.map((p, i) => {
        // every plot has a cottage; its windows light only for a real SACK holder (the visitor's glows faintly until they hold)
        const lit = i < list.length;
        const h = houses[i];
        (h.win.color as THREE.Color).setRGB(1, 0.7, 0.42).multiplyScalar(lit ? 4 : i === visitorPlot ? 0.5 : 0.02);
        return (
          <group key={i} position={p.p} rotation={[0, (p.yaw ?? 0), 0]}>
            <primitive object={h.g} />
            {i === visitorPlot && <mesh position={[0.75, 0.75, 0.5]} material={glow(0xd6b26a, 5)}><sphereGeometry args={[0.07, 10, 8]} /></mesh>}
          </group>
        );
      })}
    </group>
  );
}

export const hillPlotOf = (layout: Layout, wallet: string | null) => {
  const st = get().state;
  const i = wallet ? (st?.sackHolders ?? []).findIndex((h) => h.address === wallet.toLowerCase()) : -1;
  return layout.plots[Math.max(0, Math.min(layout.plots.length - 1, i))]?.p;
};
