import {LightCue} from "./LocalLights";
// Real chain events become scenes, each at its own set piece, one at a time from the queue (biggest dollars first),
// with a toast, a voice line, a minimap marker and a Director shot:
//   burn           -> an elf pushes a mine cart of coal down the rails into the furnace, which roars
//   buyback        -> Santa shovels coal into the furnace; the furnace roars hardest for the house token
//   mint           -> gold ingots ride the toy factory's conveyor and come out as a gift with a bow
//   redeem         -> a present in the square bursts open and the tokens fly out like confetti
//   buy            -> Santa's sleigh flies from the port and drops a gift at the buyer's house on holder hill
//   sell, pool_sell-> Krampus runs from his cave and steals a present from under the tree: three snowballs stop him
//   harvest        -> the bell rings and presents fall onto the pile under the tree
//   reward         -> a shower of gifts lands under the tree
//   arb            -> a sneaky elf climbs the giant scale and levels it
//   holder         -> a house lights up on holder hill
//   biggest buy of the day -> fireworks over the square, a banner and a sting
import { useFrame } from "@react-three/fiber";
import { CuboidCollider, RigidBody, type RapierRigidBody } from "@react-three/rapier";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { get, nextScene, onScene, playScene, usd, amount, useStore, type Ev } from "../data";
import { Actor, type ActorApi } from "./Actor";
import { banner, hud, live, toast, useHud } from "./state";
import { ANCHOR, LM, PLOTS, height } from "./world";
import { fx, useProp } from "./Town3";
import { bakedU, plotU } from "./baked";
import {salute,unlocked} from "./advent";
import { cue, director } from "./director";
import { sfx, sting, fireworkReport } from "./audio";
import { say } from "./voice";
import { CoalCart, SantaShovel, forgeView, forgeYaw } from "./Furnace";
import { RoundedBox } from "@react-three/drei";
import { Workshop, Parcel } from "./Workshop";
import { ReindeerModel } from "./Reindeer";

export const tierOf = (u?: number | null) => ((u ?? 0) >= 2500 ? 3 : (u ?? 0) >= 250 ? 2 : 1);
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const A = (k: string) => { const a = ANCHOR(k); return a ? V(a.p[0], a.p[1], a.p[2]) : V(0, 0, 0); };
let uid = 0;

/** the plot on holder hill that belongs to a wallet: the top buyers live there; anyone else gets a stable plot by hash */
export function plotOf(wallet?: string | null) {
  const b = get().boards;
  const top = (get().state?.sackHolders?.length ? get().state!.sackHolders.map((h) => h.address) : (b?.buyers ?? []).map((x) => x.wallet)).slice(0, PLOTS.length);
  const w = (wallet ?? "").toLowerCase();
  let i = top.findIndex((t) => t.toLowerCase() === w);
  if (i < 0) { let h = 0; for (const c of w) h = (h * 31 + c.charCodeAt(0)) >>> 0; i = h % PLOTS.length; }
  return { i, p: PLOTS[i] };
}

// A replay can show the sleigh, but never set a new live record.
function isBiggestToday(e: Ev) {
  return e.kind === "buy" && !e.replay && e.x?.dailyRecord === true;
}

type Item = { bursts?:number; id: number; ev: Ev; t0: number };
type Gift = { id: number; ev: Ev; from: THREE.Vector3; at: number; open?: boolean };

// a shared pile of presents under the tree: grows on harvests, Krampus takes from it on sells
export const pile = { n: 10 };

export function Events() {
  const [sleighs, setSleighs] = useState<(Item & { plot: number })[]>([]);
  const [gifts, setGifts] = useState<Gift[]>([]);
  const [raids, setRaids] = useState<Item[]>([]);
  const [carts, setCarts] = useState<Item[]>([]);
  const [shovels, setShovels] = useState<Item[]>([]);
  const packing=useHud(s=>s.packing);
  const [mint, setMint] = useState<Item>();
  const [bursts, setBursts] = useState<Item[]>([]);
  const [arbs, setArbs] = useState<Item[]>([]);
  const [rains, setRains] = useState<Item[]>([]);
  const [works, setWorks] = useState<Item[]>([]);
  const busyUntil = useRef(0);
  useEffect(()=>{
    const launch=()=>{
      const v=get().state?.ambient.vol24Usd;
      if(!director.on||!unlocked(4)||v==null||!Number.isFinite(v))return;
      const bursts=salute(v),t0=performance.now(),dur=bursts*700+2700;
      director.tourUntil=t0+dur;
      cue([0,23,0],{finale:true,dist:53,height:3,yaw:.42,orbit:.076,dur,card:{
        kicker:"25 December · Christmas finale",title:"Christmas over Ho Ho City",
        text:usd(v)+" traded in 24 hours · "+bursts+" bursts",tone:"gold"}});
      setWorks([{id:++uid,bursts,t0,ev:{id:0,kind:"finale",t:0,replay:true}}]);
    };
    window.addEventListener("christmasSalute",launch);
    return ()=>window.removeEventListener("christmasSalute",launch);
  },[]);
  useEffect(()=>{
    if(!import.meta.env.DEV||!location.search.includes("shoot"))return;
    const light=()=>setWorks([{id:++uid,t0:performance.now(),ev:{id:0,kind:"studio",t:0,replay:true}}]);
    addEventListener("studioFireworks",light);
    return ()=>removeEventListener("studioFireworks",light);
  },[]);

  function run(e: Ev) {
    const tier = tierOf(e.usd), k = e.kind;
    const who = k === "sell" || k === "pool_sell" ? "krampus" : k === "burn" || k === "reward" || k === "arb" || k === "redeem" || k === "harvest_leg" || k === "mint" ? "elf" : "santa";
    const line = lineFor(e);
    const purchase=k==="buy"||k==="pool_buy";
    if (k !== "sell" && k !== "pool_sell") {
      if (e.replay&&!director.on) toast({ who, title: line.title, text: line.text, kind: k, replay: true });
      if(!e.replay)void say(e);
    }
    const it = { id: ++uid, ev: e, t0: performance.now() };
    const card = { kicker: (e.replay ? "Replay · " : "Live · ") + (e.sym ?? "SACK"), title: line.title, text: line.text, tone: (who === "krampus" ? "berry" : who === "elf" ? "pine" : "gold") as "gold" | "berry" | "pine" };
    if (purchase) {
      const { i, p } = plotOf(e.wallet);
      setSleighs((s) => [...s.slice(-1), { ...it, plot: i }]);
      sfx("sleigh");
      live.markers.set("sleigh", { x: p.x, z: p.z, kind: "gift", label: "Gift drop" });
      cue(A("sleigh_pad"), { dist: 12, height: 3.7, dur: 10600, card, follow:it.id, yaw:2.42, orbit:-.044 });
      if (isBiggestToday(e)) {
        setTimeout(() => {
          setWorks((w) => [...w, { ...it, t0: performance.now(), id: ++uid }]);
          banner("Biggest buy of the day", `Someone bought ${usd(e.usd)} of ${e.sym ?? "the basket"}`);
          sting("whale");
          cue(V(0, 16, 0), { dist: 48, height: 5, yaw:.35, orbit:-.048, dur: 7000, card: { kicker: "Fireworks", title: "Biggest buy of the day", text: `${usd(e.usd)} of ${e.sym}`, tone: "gold" } });
        }, 9000);
        return 16000;
      }
      if (tier === 3) sting("whale");
      return 11000;
    }
    if (k === "sell" || k === "pool_sell") {
      setRaids((r) => (r.length >= 2 ? r : [...r, it]));
      return 0;
    }
    if (k === "burn") {
      setCarts((c) => [...c.slice(-1), it]);
      cue(forgeView, { dist: 8, height: 2.45, dur: 6600, card, follow:it.id, yaw: forgeYaw+.86, orbit: -.034 });
      return 7000;
    }
    if (k === "buyback") {
      setShovels((c) => [...c.slice(-1), it]);
      fx.bell = 0.6;
      cue(forgeView, { dist: 5.8, height: .95, dur: 6500, card, yaw: forgeYaw+.49, orbit: -.032 });
      return 7000;
    }
    if (k === "reward" || k === "harvest_leg" || k === "harvest") {
      fx.bell = 1; sfx("bell");
      setRains((r) => [...r.slice(-1), it]);
      cue(V(0, 2.45, 5.8), { dist: 10.8, height: .38, yaw: -.14, orbit:.037, dur: 6500, card });
      return 6500;
    }
    if (k === "mint" || k === "create") {
      setMint(it);
      sfx("factory");
      cue(A("conveyor_end").add(V(0,.54,2.1)), { dist: 5.6, height: 1.27, yaw: -1.15, dur: 7500, card, orbit: 0.07 });
      return 8000;
    }
    if (k === "redeem") {
      setBursts((b) => [...b.slice(-1), it]);
      sfx("unwrap");
      cue(V(1.1, 1.5, 11), { dist: 5.8, height: 1, yaw:.32, orbit:.038, dur: 5500, card });
      return 5500;
    }
    if (k === "arb") {
      setArbs((a) => [...a.slice(-1), it]);
      cue(A("scale_pivot").add(V(0,-1.65,0)), { dist: 8.9, height: .29, yaw: 2.06, orbit:.04, dur: 7000, card });
      return 7000;
    }
    if (k === "holder") {
      const { p } = plotOf(e.wallet);
      holderGlow.set(plotOf(e.wallet).i, performance.now());
      cue(V(p.x, p.y + 2.6, p.z), { dist: 13, height: 2.2, yaw:p.yaw-.14, orbit:.052, dur: 5000, card });
      return 5000;
    }
    return 3000;
  }

  useEffect(() => { const off = onScene(e => { busyUntil.current = performance.now() + run(e); }); return () => { off(); }; }, []); // eslint-disable-line
  useFrame(() => {
    const now = performance.now();
    if (hud().started && hud().ready && !hud().inside && !hud().menu && !live.cinematic && !document.hidden && now > director.tourUntil && now > busyUntil.current) {
      const e = nextScene();
      if (e) playScene(e);
    }
  });
  const done = <T extends { id: number }>(set: React.Dispatch<React.SetStateAction<T[]>>, id: number) => () => set((x) => x.filter((y) => y.id !== id));
  return (
    <>
      <TreePile />
      <HillHouses />
      {sleighs.map((s) => <SleighRun key={s.id} s={s} onDrop={(p) => setGifts((g) => [...g, { id: ++uid, ev: s.ev, from: p, at: performance.now() }])} onDone={done(setSleighs, s.id)} />)}
      {gifts.map((g) => <GiftDrop key={g.id} g={g} onDone={done(setGifts, g.id)} />)}
      {raids.map((r) => <KrampusRaid key={r.id} r={r} onDone={done(setRaids, r.id)} />)}
      {carts.map((c) => <CoalCart key={c.id} id={c.id} start={c.t0} tier={tierOf(c.ev.usd)} onDone={done(setCarts, c.id)} />)}
      {shovels.map((c) => <SantaShovel key={c.id} start={c.t0} tier={tierOf(c.ev.usd)} onDone={done(setShovels, c.id)} />)}
      <Workshop start={packing||mint?.t0} count={6} />
      {bursts.map((b) => <RedeemBurst key={b.id} b={b} onDone={done(setBursts, b.id)} />)}
      {arbs.map((a) => <ArbElf key={a.id} a={a} onDone={done(setArbs, a.id)} />)}
      {rains.map((r) => <PresentRain key={r.id} r={r} onDone={done(setRains, r.id)} />)}
      {works.map((w) => <Fireworks key={w.id} w={w} onDone={done(setWorks, w.id)} />)}
    </>
  );
}

// ------------------------------------------------------------------ the gift pile under the tree
const PILE_MAX = 28;
function TreePile() {
  const gift = useProp("gift");
  const seeded=useRef(false);
  const counts = useStore((s) => s.state?.counts);
  useEffect(() => {
    if (!counts || seeded.current) return;
    seeded.current=true;
    const c = (k: string) => counts?.find((x) => x.kind === k)?.c ?? 0;
    pile.n = Math.max(6, Math.min(PILE_MAX, 10 + c("harvest") * 3 + c("harvest_leg") - Math.floor((c("sell") + c("pool_sell")) / 4)));
  }, [counts]);
  const batches=useMemo(()=>{
    gift.updateMatrixWorld(true);
    const d=new THREE.Object3D();
    const meshes:THREE.InstancedMesh[]=[];
    gift.traverse(part=>{
      if(!(part instanceof THREE.Mesh))return;
      const tintable=part.material.name.startsWith("M_red");
      const mat=tintable?part.material.clone():part.material;
      if(tintable)mat.color.setHex(0xffffff);
      const batch=new THREE.InstancedMesh(part.geometry,mat,PILE_MAX);
      batch.receiveShadow=batch.castShadow=true;
      for(let i=0;i<PILE_MAX;i++){
        const a=i*2.399+.3,r=4.9+(i%3)*.55,s=.45+((i*37)%10)/22;
        d.position.set(Math.cos(a)*r,height(0,0)+.02+(i>=18?s*.9:0),Math.sin(a)*r);
        d.rotation.y=a*1.7;d.scale.setScalar(s);d.updateMatrix();
        batch.setMatrixAt(i,d.matrix.multiply(part.matrixWorld));
        if(tintable)batch.setColorAt(i,new THREE.Color(GIFT_COLS[i%GIFT_COLS.length]));
      }
      batch.computeBoundingSphere();
      meshes.push(batch);
    });
    return meshes;
  },[gift]);
  useFrame(()=>{for(const b of batches)b.count=Math.min(pile.n,PILE_MAX);});
  return <>{batches.map((b,i)=><primitive key={i} object={b}/>)}</>;
}
const GIFT_COLS = [0x8e1b25, 0x1f5c3a, 0xd8b56c, 0xf2ece0, 0x23405e];
function tint(o: THREE.Object3D, i: number) {
  o.traverse((x) => {
    const m = x as THREE.Mesh;
    if (m.isMesh) {
      const src = m.material as THREE.MeshStandardMaterial;
      if (src.name.startsWith("M_red")) { const c = src.clone(); c.color.setHex(GIFT_COLS[i % GIFT_COLS.length]); if (i % 5 === 2) c.metalness = 0.6; m.material = c; }
    }
  });
}

// ------------------------------------------------------------------ holder hill: a cottage per plot, lit for its holder
export const holderGlow = new Map<number, number>();
function HillHouses() {
  const st = useStore((s) => s.state);
  const boards = useStore((s) => s.boards);
  const owners = useMemo(() => (st?.sackHolders?.length ? st.sackHolders.map((h) => h.address) : (boards?.buyers ?? []).map((b) => b.wallet)).slice(0, PLOTS.length), [st?.sackHolders, boards?.buyers]);
  useFrame(() => {
    const now = performance.now();
    PLOTS.forEach((_, i) => {
      const owned = i < owners.length;
      const age=now-(holderGlow.get(i)??-Infinity);
      const pulse=THREE.MathUtils.smoothstep(age,180,920)*Math.max(0,1-age/8000);
      // an owned cottage keeps a light on (brighter after dark); a delivery or a new holder makes it blaze
      plotU[i].value = (owned ? 0.25 + bakedU.uGlow.value * 0.9 : 0) + pulse * 2.5;
    });
  });
  return null;
}

// ------------------------------------------------------------------ the sleigh: from the port to the buyer's house
function SleighRun({ s, onDrop, onDone }: { s: Item & { plot: number }; onDrop: (p: THREE.Vector3) => void; onDone: () => void }) {
  const g = useRef<THREE.Group>(null);
  const { curve, dropAt, drop } = useMemo(() => {
    const pad = A("sleigh_pad"), launch = A("sleigh_launch");
    const p = PLOTS[s.plot];
    // Deliver to the doorstep, outside the cottage collider and roof overhang.
    const drop=V(p.x+Math.sin(p.yaw)*3.48,0,p.z+Math.cos(p.yaw)*3.48);
    drop.y=height(drop.x,drop.z);
    const pts = [pad.clone().setY(pad.y + 0.6), launch.clone().setY(launch.y + 2), V(launch.x * 0.6, 22, launch.z * 0.6), V(0, 30, 0),
      V(drop.x * 0.6, 26, drop.z * 0.6), drop.clone().setY(drop.y + 14), V(drop.x + 20, 30, drop.z + 10), V(60, 34, -20), V(pad.x - 10, 22, pad.z - 20), pad.clone().setY(pad.y + 0.6)];
    const curve = new THREE.CatmullRomCurve3(pts, false, "centripetal");
    let best = 0, bd = 1e9;
    for (let i = 0; i <= 300; i++) { const q = curve.getPointAt(i / 300); const d = Math.hypot(q.x - drop.x, q.z - drop.z); if (d < bd) { bd = d; best = i / 300; } }
    return { curve, dropAt: best, drop };
  }, [s.plot]);
  const dropped = useRef(false);
  const DUR = 17400;
  useFrame((_,dt) => {
    const u = Math.min(1, (performance.now() - s.t0) / DUR);
    const e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
    const p = curve.getPointAt(e), q = curve.getPointAt(Math.min(1, e + 0.004));
    if (g.current) {
      g.current.position.copy(p); g.current.lookAt(q);
      const tangent=curve.getTangentAt(e), bend=curve.getTangentAt(Math.min(1,e+.018));
      g.current.rotateZ(THREE.MathUtils.clamp(tangent.cross(bend).y,-.28,.28));
    }
    if(director.shot?.follow===s.id){
      const focus=director.shot.target;
      if(!dropped.current)focus.copy(p).addScaledVector(q.clone().sub(p).normalize(),2.3).y+=1.2;
      else {focus.x=drop.x;focus.z=drop.z;focus.y=Math.max(drop.y+1.4,focus.y-2.9*dt);}
    }
    if (!dropped.current && e >= dropAt) {
      dropped.current = true; onDrop(drop.clone().setY(p.y)); sfx("drop", p.distanceTo(live.player));
      holderGlow.set(s.plot, performance.now());
      
    }
    if (u >= 1) { live.markers.delete("sleigh"); onDone(); }
  });
  return (
    <group ref={g}><MailCoach running/></group>
  );
}
const hipPoint=new THREE.Vector3();
function seated(root:THREE.Group){
  const hip=root.getObjectByName("pelvis");
  if(hip&&root.parent)root.position.sub(root.parent.worldToLocal(hip.getWorldPosition(hipPoint)));
}
export function MailCoach({passenger,running}:{passenger?:import("./assets").CastName;running:boolean}){
  const red = useMemo(() => new THREE.MeshPhysicalMaterial({ color: 0x8e1b25, roughness: 0.35, clearcoat: 1 }), []);
  const gold = useMemo(() => new THREE.MeshStandardMaterial({ color: 0xd8b56c, metalness: 1, roughness: 0.25 }), []);
  const trim = useMemo(()=>{
    const tube=(points:THREE.Vector3[],radius:number)=>new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points),36,radius,8,false);
    return {
      runner:tube([V(0,.34,-1.54),V(0,.13,-1.32),V(0,.13,1.16),V(0,.3,1.59),V(0,.61,1.65),V(0,.76,1.47),V(0,.61,1.36)],.054),
      rail:tube([V(0,1.55,-1.19),V(0,1.24,-.94),V(0,.87,.33),V(0,1.2,1.14)],.047),
      trace:tube([V(0,1.1,1.07),V(0,.85,2.1),V(0,1.11,3.45),V(0,1.,4.73),V(0,1.18,6.01)],.023)
    };
  },[]);
  return <>
      <RoundedBox material={red} args={[1.65,.35,2.65]} radius={.16} position={[0,.62,0]}/>
      <RoundedBox material={red} args={[1.64,1.1,.32]} radius={.13} position={[0,1.06,-1.12]} rotation-x={-.21}/>
      <RoundedBox material={red} args={[1.6,.66,.29]} radius={.13} position={[0,.9,1.14]} rotation-x={.21}/>
      <RoundedBox material={gold} args={[1.68,.1,2.51]} radius={.04} position={[0,.56,0]}/>
      {[-.72,.72].map(x=><group key={x} position-x={x}>
        <mesh geometry={trim.runner} material={gold}/>
        <mesh geometry={trim.rail} material={gold}/>
        <mesh geometry={trim.trace} material={gold}/>
        {[-.85,.85].map(z=><mesh key={z} material={gold} position={[0,.34,z]} rotation-x={-.35}><cylinderGeometry args={[.065,.06,.48,10]}/></mesh>)}
      </group>)}
      <RoundedBox material={red} args={[1.48,.25,.76]} radius={.09} position={[0,.89,-.49]}/>
      <group position={[passenger?-.365:0,1.15,-.53]}><Actor name="santa" initial="Sitting_Idle_Loop" pose={seated}/></group>
      {passenger&&<group name="Mail passenger" position={[.365,1.15,-.53]}><Actor name={passenger} initial="Sitting_Idle_Loop" pose={seated}/></group>}
      <LightCue color={0xffc887} intensity={25} distance={16} />
      <LightCue position={[.7,2.9,6.9]} intensity={12} distance={6} color="#ffe0ad"/>
      <Reindeer running={running}/>
  </>;
}
/** four reindeer pulling ahead of the sleigh, in pairs, galloping out of step */
function Reindeer({running}:{running:boolean}) {
  return (
    <>
      {[0, 1, 2, 3].map((i) => (
        <group key={i} position={[(i % 2 ? 0.8 : -0.8), 0.1, 3.4 + Math.floor(i / 2) * 2.6]}>
          <ReindeerModel clip={running?"Run":"Idle"} speed={1.1} offset={i * 0.23} />
        </group>
      ))}
    </>
  );
}

// ------------------------------------------------------------------ gifts: fall on a parachute, land, then the player opens them
function GiftDrop({ g, onDone }: { g: Gift; onDone: () => void }) {
  const rb = useRef<RapierRigidBody>(null);
  const src = useProp("gift");
  const model = useMemo(() => { const m = src.clone(true); tint(m, g.id); return m; }, [src, g.id]);
  const chute = useMemo(() => new THREE.MeshStandardMaterial({ color: 0xf2ece0, roughness: 0.8, side: THREE.DoubleSide }), []);
  const [landed, setLanded] = useState(false);
  const key = "gift" + g.id;
  const tier = tierOf(g.ev.usd);
  const size = 0.5 + tier * 0.2;
  useEffect(() => () => { live.interactables.delete(key); live.markers.delete(key); }, [key]);
  useFrame(() => {
    const b = rb.current; if (!b) return;
    const p = b.translation(), v = b.linvel();
    if (!landed) {
      if (v.y < -2.4) b.setLinvel({ x: v.x * 0.98, y: -2.4, z: v.z * 0.98 }, true);
      if (p.y < height(p.x, p.z) + size + 0.25) setLanded(true);
    }
    if(g.ev.replay){if(landed||performance.now()-g.at>12000)onDone();return}
    const pos = new THREE.Vector3(p.x, p.y, p.z);
    live.markers.set(key, { x: p.x, z: p.z, kind: "gift" });
    if (landed) live.interactables.set(key, {
      pos, r: 2.6, label: `Open the gift · ${g.ev.sym ?? ""} ${usd(g.ev.usd)}`,
      act: () => {
        collectCard(g.ev.sym);
        sfx("unwrap");
        setTimeout(() => sfx("open_voice"), 700);
        onDone();
      },
    });
    if (performance.now() - g.at > 240000) onDone(); // gifts melt into the snow after 4 minutes
  });
  return (
    <RigidBody ref={rb} position={g.from.toArray()} colliders={false} linearDamping={0.3} angularDamping={2}>
      <CuboidCollider args={[size / 2, size / 2, size / 2]} density={2} friction={1} position={[0, size / 2, 0]} />
      <primitive object={model} scale={size} />
      {!landed && <group scale={size}>
        <mesh material={chute} position={[0,3,0]} scale-y={.55}><sphereGeometry args={[2, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2]} /></mesh>
        {Array.from({length:8},(_,k)=><group key={k} rotation-y={k*Math.PI/4}>
          <mesh position={[1.19,1.95,0]} rotation-z={-.655}><cylinderGeometry args={[.012,.012,2.66,5]}/><meshStandardMaterial color="#d8b583"/></mesh>
        </group>)}
      </group>}
      <LightCue color={0xffd28a} intensity={landed ? 5 : 0} distance={5} position={[0, 1, 0]} />
    </RigidBody>
  );
}

/** opening a gift collects that token's card; all six make a Full Sack (shown in the menu) */
export function collectCard(sym?: string | null) {
  if (!sym) return;
  const k = "np.cards"; const have = new Set<string>(JSON.parse(localStorage.getItem(k) ?? "[]"));
  if (have.has(sym)) return;
  have.add(sym); localStorage.setItem(k, JSON.stringify([...have]));
  const legs = (get().state?.legs ?? []).filter((l) => !l.reward).map((l) => l.s);
  const full = legs.length > 0 && legs.every((s) => have.has(s));
  toast({ who: "you", title: full ? "Full Sack!" : `${sym} card collected`, text: full ? "You hold a card for every token in the sack." : `${[...have].filter((s) => legs.includes(s)).length} of ${legs.length} cards` });
}

// ------------------------------------------------------------------ Krampus: from the cave to the tree pile; three snowballs chase him off
function KrampusRaid({ r, onDone }: { r: Item; onDone: () => void }) {
  const actor = useRef<ActorApi>(null);
  const g = useRef<THREE.Group>(null);
  const cave = LM.cave;
  const pos = useRef(V(cave.x, height(cave.x, cave.z), cave.z));
  const state = useRef<"out" | "flee" | "home">("out");
  const hits = useRef(0), resume = useRef(0);
  const chest = useRef(new THREE.Vector3());
  const carried = useRef(false);
  const key = "krampus" + r.id;
  const tierSpeed = 4.2 + tierOf(r.ev.usd) * 0.6;
  const gift = useProp("gift");
  const loot = useMemo(() => { const m = gift.clone(true); tint(m, 1); m.scale.setScalar(0.55); m.position.set(0, 1.0, 0.45); m.visible = false; return m; }, [gift]);
  useEffect(() => {
    fx.cave = 4;
    live.targets.set(key, {
      pos: chest.current, r: 0.94,
      hit: () => {
        if (state.current === "home") return;
        hits.current += 1;
        resume.current = performance.now() + 520;
        actor.current?.play("Hit_Knockback", 0.05, true);
        if (hits.current >= 3) {
          if (carried.current) { pile.n = Math.min(PILE_MAX, pile.n + 1); carried.current = false; loot.visible = false; }
          state.current = "home";
          toast({ who: "krampus", title: "Krampus drops the present", text: "Three snowballs did it. It's back under the tree." });
          sfx("krampus_flee");
          setTimeout(() => sfx("chased_voice"), 1600);
        } else sfx("krampus_hit");
      },
    });
    return () => { live.targets.delete(key); live.markers.delete(key); fx.cave = 1; };
  }, []); // eslint-disable-line
  useFrame((_, dt) => {
    const a = actor.current; if (!a || !g.current) return;
    const target = state.current === "out" ? V(0, 0, 0) : V(cave.x, 0, cave.z);
    const p = pos.current;
    const d = V(target.x - p.x, 0, target.z - p.z);
    const dist = d.length();
    if (performance.now() - r.t0 > 1000 && performance.now() >= resume.current) {
      const sp = state.current === "out" ? tierSpeed : 7.5;
      if (dist > (state.current === "out" ? 5.6 : 1.2)) {
        d.normalize();
        p.x += d.x * sp * dt; p.z += d.z * sp * dt;
        g.current.rotation.y = Math.atan2(d.x, d.z);
        a.play(sp > 6 ? "Sprint_Loop" : "Jog_Fwd_Loop", 0.2);
      } else if (state.current === "out") {
        state.current = "flee";
        a.play("PickUp_Table", 0.1, true);
        resume.current = performance.now() + 900;
        setTimeout(() => { if (state.current !== "home" || hits.current < 3) { carried.current = true; loot.visible = true; pile.n = Math.max(0, pile.n - 1); } }, 700);

      } else { onDone(); return; }
    }
    p.y = height(p.x, p.z);
    g.current.position.copy(p);
    chest.current.copy(p).y += 1.0;
    if(director.shot?.follow===r.id)director.shot.target.copy(chest.current);
    live.markers.set(key, { x: p.x, z: p.z, kind: "krampus" });
  });
  return (
    <group ref={g}>
      <Actor ref={actor} name="krampus" initial="Idle_Loop" />
      <primitive object={loot} />
      <LightCue color={0x55ff88} intensity={8} distance={6} position={[0, 2, 0]} />
    </group>
  );
}

// ------------------------------------------------------------------ redeem: a present bursts open, the tokens fly out like confetti
function RedeemBurst({ b, onDone }: { b: Item; onDone: () => void }) {
  const lid=useRef<THREE.Group>(null!), glow=useRef<THREE.PointLight>(null!);
  const at = V(1.1, height(1.1, 11), 11);
  const parts = useRef<THREE.InstancedMesh>(null);
  const N = 90;
  const seeds = useMemo(() => Array.from({ length: N }, () => V((Math.random() - 0.5) * 6, 6 + Math.random() * 6, (Math.random() - 0.5) * 6)), []);
  const cols = useMemo(() => { const c = new Float32Array(N * 3); const pal = [[0.95, 0.75, 0.35], [0.8, 0.1, 0.15], [0.15, 0.5, 0.3], [0.96, 0.93, 0.86]]; for (let i = 0; i < N; i++) c.set(pal[i % 4], i * 3); return c; }, []);
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ metalness: 0.6, roughness: 0.3, side: THREE.DoubleSide }), []);
  useEffect(() => { const m = parts.current; if (m) { m.instanceColor = new THREE.InstancedBufferAttribute(cols, 3); } }, [cols]);
  const DUR = 5500;
  useFrame(() => {
    const t = (performance.now() - b.t0) / 1000;
    const release=THREE.MathUtils.smoothstep(t,.7,1.18);
    lid.current.rotation.x=-release*1.93-.17*Math.sin(Math.max(0,t-1.18)*11)*Math.exp(-Math.max(0,t-1.18)*3);
    glow.current.intensity=.6+16*release*Math.exp(-Math.max(0,t-1.18)*2.1);
    const m = parts.current;
    if (m) {
      const d = new THREE.Object3D(); const k = Math.max(0, t - 1.0);
      seeds.forEach((v, i) => {
        d.position.set(at.x + v.x * k, at.y + 1.08 + v.y * k - 4.5 * k * k, at.z + v.z * k);
        if (d.position.y < at.y) d.position.y = at.y + 0.02;
        d.rotation.set(k * 6 + i, k * 4 + i * 0.7, 0); d.scale.setScalar(k > 0 ? .18*(1-THREE.MathUtils.smoothstep(k,3,4.4)) : 0); d.updateMatrix(); m.setMatrixAt(i, d.matrix);
      });
      m.instanceMatrix.needsUpdate = true;
    }
    if (t * 1000 >= DUR) onDone();
  });
  return <><group position={at} rotation-y={.66} scale={1.42}><Parcel lid={lid}/>
      <LightCue ref={glow} position={[0,.77,0]} color="#ffbb62" distance={4}/>
    </group><instancedMesh ref={parts} args={[undefined, mat, N]} frustumCulled={false}><planeGeometry args={[.55, 1.35]} /></instancedMesh></>;
}

// ------------------------------------------------------------------ arb: a sneaky elf walks up to the scale and levels it
function ArbElf({ a, onDone }: { a: Item; onDone: () => void }) {
  const piv = A("scale_pivot");
  const yaw=ANCHOR("scale_pivot")!.yaw!;
  const local=(x:number,z:number)=>V(x,0,z).applyAxisAngle(V(0,1,0),yaw).add(piv);
  const from=local(4.2,2.9),to=local(2.34,.53);
  const chime=useRef(false), weight=useRef<THREE.Group>(null!), bar=useProp("ingot");
  const g = useRef<THREE.Group>(null), actor = useRef<ActorApi>(null);
  const DUR = 7000;
  useFrame(() => {
    const t = (performance.now() - a.t0) / DUR;
    const k = THREE.MathUtils.clamp(t / 0.45, 0, 1);
    const p = from.clone().lerp(to, k); p.y = height(p.x, p.z);
    if (g.current) { g.current.position.copy(p); g.current.rotation.y = Math.atan2(to.x - from.x, to.z - from.z); }
    const settle=Math.max(0,t-.45);
    fx.scale=t<.45 ? -.285+.022*Math.sin(t*17) : -.285*Math.exp(-settle*9)*Math.cos(settle*21);
    const lift=THREE.MathUtils.smoothstep(t,.405,.5);
    const hand=actor.current?.root.getObjectByName("middle_01_r");
    if(hand && weight.current) {
      hand.getWorldPosition(weight.current.position);
      const pan=local(2.4*Math.cos(fx.scale),.22);
      pan.y=piv.y+2.4*Math.sin(fx.scale)-1.48;
      weight.current.position.lerp(pan,lift);
      weight.current.position.y+=Math.sin(lift*Math.PI)*.28;
      weight.current.rotation.y=yaw;
      weight.current.scale.setScalar(.77*(1-THREE.MathUtils.smoothstep(t,.91,1)));
      weight.current.visible=t>=0;
    }
    if(t>.53&&!chime.current){chime.current=true;sfx("bell",30);}
    if (t < 0.41) actor.current?.play("Walk_Carry_Loop", 0.2, false, 0.8);
    else if (t < 0.75) { actor.current?.play("Push_Loop", 0.2); if(g.current)g.current.rotation.y=yaw+Math.PI; }
    else actor.current?.play("Yes", 0.2);
    if (t >= 1) onDone();
  });
  return <><group ref={g}><Actor ref={actor} name="elf2" initial="Walk_Carry_Loop" /></group><group ref={weight}><primitive object={bar}/></group></>;
}

// ------------------------------------------------------------------ harvest: presents fall onto the pile under the tree
function PresentRain({ r, onDone }: { r: Item; onDone: () => void }) {
  const gift = useProp("gift");
  const n = 4 + tierOf(r.ev.usd) * 2;
  const boxes = useMemo(() => Array.from({ length: n }, (_, i) => { const b = gift.clone(true); tint(b, i + 7); b.scale.setScalar(0.5); return b; }), [gift, n]);
  const seeds = useMemo(() => boxes.map((_, i) => ({ a: .72 + (i*2.4 % 1.64), r: 5.6 + Math.random() * 1.5, d: i * 0.35 })), [boxes]);
  const added = useRef(0);
  useFrame(() => {
    const t = (performance.now() - r.t0) / 1000;
    boxes.forEach((b, i) => {
      const s = seeds[i]; const k = THREE.MathUtils.clamp((t - s.d) / 1.8, 0, 1);
      b.position.set(Math.cos(s.a) * s.r, height(0, 0) + 12 * (1 - k * k), Math.sin(s.a) * s.r);
      const bounce=Math.max(0,t-s.d-1.8);
      b.position.y+=Math.abs(Math.sin(bounce*11))*.5*Math.exp(-bounce*5);
      b.rotation.set(Math.PI*2*k, k*5+i, Math.sin(k*Math.PI)*.64);
      b.visible=k>0;
      b.scale.setScalar(.58*(1-THREE.MathUtils.smoothstep(t,5.8,6.48)));
      if (k >= 1 && added.current <= i) { added.current = i + 1; pile.n = Math.min(PILE_MAX, pile.n + 1); sfx("land", b.position.distanceTo(live.player)); }
    });
    if (t > 6.5) onDone();
  });
  return <>{boxes.map((b, i) => <primitive key={i} object={b} />)}</>;
}

// ------------------------------------------------------------------ fireworks over the square
function Fireworks({ w, onDone }: { w: Item; onDone: () => void }) {
  const N = w.bursts??6, P = 250;
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const dir = new Float32Array(N * P * 3), meta = new Float32Array(N * P * 2), col = new Float32Array(N * P * 3);
    const pal = [[1, 0.8, 0.4], [1, 0.25, 0.25], [0.4, 1, 0.55], [1, 0.95, 0.85]];
    for (let b = 0; b < N; b++) for (let i = 0; i < P; i++) {
      const k = b * P + i; const u = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2, r = Math.sqrt(1 - u * u);
      dir.set([r * Math.cos(th), u, r * Math.sin(th)], k * 3); meta.set([b * 0.7, 6 + (N-6)*.27 + Math.random() * 4], k * 2); col.set(pal[(b + (i % 2)) % 4], k * 3);
    }
    g.setAttribute("position", new THREE.BufferAttribute(dir, 3)); g.setAttribute("aMeta", new THREE.BufferAttribute(meta, 2)); g.setAttribute("aCol", new THREE.BufferAttribute(col, 3));
    return g;
  }, []);
  const origins = useMemo(() => Array.from({ length: N }, (_, b) => V(Math.sin(b * 2.3) * 14, 22 + (b % 3) * 4, Math.cos(b * 2.3) * 14)), []);
  const mat = useMemo(() => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uT: { value: 0 }, uO: { value: origins } },
    vertexShader: `attribute vec2 aMeta; attribute vec3 aCol; uniform float uT; uniform vec3 uO[${N}]; varying vec3 vC; varying float vA;
      void main(){ int b = int(aMeta.x / 0.7 + 0.5); float t = uT - aMeta.x; vA = t > 0.0 ? clamp(1.0 - t / 2.2, 0.0, 1.0) : 0.0; vC = aCol;
        vec3 p = uO[b] + position * aMeta.y * (1.0 - exp(-t * 2.2)) - vec3(0.0, 2.5 * t * t * 0.3, 0.0);
        vec4 mv = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = 370.0 / max(1.,-mv.z) * vA; }`,
    fragmentShader: `varying vec3 vC; varying float vA; void main(){ float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard; gl_FragColor = vec4(vC * 3.0, (1.0-smoothstep(0.0, 0.5, d)) * vA); }`,
  }), [origins]);
  const pops = useRef(0);
  useFrame(() => {
    const t = (performance.now() - w.t0) / 1000; mat.uniforms.uT.value = t;
    if (t > pops.current * 0.7 && pops.current < N) { fireworkReport(pops.current++); }
    if (t > N * 0.7 + 2.5) onDone();
  });
  return <points geometry={geo} material={mat} frustumCulled={false} />;
}

// ------------------------------------------------------------------ what the toast says
export function lineFor(e: Ev): { title: string; text: string } {
  const w = "Someone";
  const sym = e.sym ?? "a token", d = usd(e.usd);
  switch (e.kind) {
    case "buy": return {title:tierOf(e.usd)===3?"Whale on the rooftops":(["Special delivery","Straight to the nice list","Santa’s got a new stop"])[Math.abs(e.id||0)%3],text:`Someone bought ${sym} for ${d}. The sleigh is off to Holder Hill.`};
    case "pool_buy":return {title:"A sack off the shelf",text:`Someone bought ${amount(e.amt)} SACK from the pool. Look for the sleigh.`};
    case "burn": return { title: "Into the furnace", text: `Someone burned ${amount(e.amt)} ${sym}. The furnace is lit.` };
    case "buyback": return { title: "Stoking the furnace", text: `The house burned ${amount(e.amt)} MONTRA in a buyback.` };
    case "reward": return { title: `${sym} pays its holders`, text: `${d} paid out. Gifts are falling under the tree.` };
    case "harvest_leg": return { title: "Rewards collected", text: `${sym} paid the sack ${d}.` };
    case "harvest": return { title: "The bell rings", text: "Rewards collected for every holder of the sack. Presents fall under the tree." };
    case "mint": return { title: "Gold in, gifts out", text: `Someone ${e.x?.raw==="buy"?"bought":"minted"} ${amount(e.amt)} SACK. The factory is wrapping it.` };
    case "create": return { title: "Santa's Sack is born", text: "Ho ho hold." };
    case "redeem": return { title: "Opened early", text: `Someone redeemed ${amount(e.amt)} SACK. The tokens fly out.` };
    case "arb": return { title: "The scale is level again", text: "An elf matched the pool to what the sack holds." };
    case "holder": return { title: "A light on holder hill", text: `${w} now holds the sack. Welcome to the North Pole.` };
    default: return { title: e.kind, text: `${sym} ${d}` };
  }
}
