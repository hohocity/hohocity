// The director: takes one real event at a time from the queue and acts it out in the village, with Santa's line.
//   burn            -> an elf's mine cart rolls into the furnace, the furnace roars, sparks from the stack
//   buyback         -> the same, with Santa shovelling (Montra's own buyback burns MONTRA)
//   buy / pool_buy  -> the sleigh leaves the port and drops a gift on a house; the gift's size follows the dollars
//   sell / pool_sell-> Krampus comes out of his cave, stomps to the tree and takes a present back with him
//   mint            -> a gift rolls off the toy factory's conveyor onto the pile under the tree
//   redeem          -> a present is opened in the square and the tokens burst out
//   harvest         -> the bell rings and presents fall from the sky onto the pile
//   reward / harvest_leg -> gold coins rain on that token's ornament
//   arb             -> an elf levels the brass scale (pool price back to the basket's value)
//   holder          -> a new cottage lights up on holder hill
//   create          -> fireworks over the tree
import { useFrame } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { get, nextScene, onScene, playScene, set, short, usd, amount, type Ev } from "../data";
import { fx } from "./fx";
import { ORNAMENTS } from "./Tree";
import { PROPS, type Layout } from "./Village";
import { say } from "../audio/voice";

type Act = { start: number; dur: number; tick: (t: number, el: number) => void; end?: () => void };
const V = (p: [number, number, number]) => new THREE.Vector3(...p);
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
export const tierOf = (u?: number | null) => ((u ?? 0) >= 2500 ? 3 : (u ?? 0) >= 250 ? 2 : 1);

let dayMaxBuy = 0;

export function Director({ layout }: { layout: Layout }) {
  const root = useRef<THREE.Group>(null);
  const acts = useRef<Act[]>([]);
  const busyUntil = useRef(0);
  const A = (k: string) => V(layout.anchors[k]?.p ?? [0, 0, 0]);

  function add(o: THREE.Object3D) { root.current?.add(o); return o; }
  function drop(o: THREE.Object3D) { o.removeFromParent(); }
  function clone(name: string) { const p = PROPS[name]; return p ? p.clone() : new THREE.Object3D(); }
  function focus(p: THREE.Vector3, dist = 22, ms = 6000, height = 9) { fx.focus = { p: [p.x, p.y, p.z], dist, until: performance.now() + ms, height }; }

  function run(e: Ev) {
    const now = performance.now();
    const tier = tierOf(e.usd);
    const k = e.kind;
    caption(e);
    say(e);
    if (k === "burn" || k === "buyback") {
      const s = A("cart_start"), t = A("cart_end"), mouth = A("furnace_mouth");
      const cart = add(clone("prop_cart"));
      const yaw = Math.atan2(t.x - s.x, t.z - s.z);
      cart.rotation.y = yaw;
      let santa: THREE.Object3D | null = null;
      if (k === "buyback") {
        santa = add(clone("prop_santa"));
        const side = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw)).multiplyScalar(1.6);
        santa.position.copy(mouth).add(side).setY(0.1);
        santa.scale.setScalar(1.3);
        santa.lookAt(mouth.x, 0.1, mouth.z);
      }
      focus(mouth, 18, 6500, 7);
      acts.current.push({ start: now, dur: 5200, tick: (u) => {
        const m = ease(Math.min(1, u / 0.62));
        cart.position.lerpVectors(s, t, m);
        if (u > 0.62 && !fx.roarUntil) {}
        if (santa) santa.rotation.x = Math.sin(u * 30) * 0.12;
        if (u > 0.6 && (cart.userData.roared !== true)) {
          cart.userData.roared = true;
          fx.roar = 3 + tier * 2.5 + (k === "buyback" ? 3 : 0);
          fx.roarUntil = performance.now() + 2600;
          fx.sparks.push({ at: 0, pos: layout.anchors.furnace_smoke.p, n: 140 * tier, color: 0xff8a3a });
          fx.sparks.push({ at: 0, pos: [mouth.x, mouth.y + 0.8, mouth.z], n: 80 * tier, color: 0xffb060 });
        }
        if (u > 0.66) cart.scale.setScalar(Math.max(0.001, 1 - (u - 0.66) * 4));
      }, end: () => { drop(cart); if (santa) drop(santa); } });
      return 5200;
    }
    if (k === "buy" || k === "pool_buy") {
      const pad = A("sleigh_pad"), launch = A("sleigh_launch");
      // the house the gift lands on: a lit window of the village, or holder hill for SACK buys
      const targets = k === "pool_buy" ? layout.plots.map((p) => V(p.p)) : layout.windows.map(V);
      const target = targets[Math.abs(hashStr(e.wallet ?? e.tx ?? "")) % targets.length].clone();
      const team = new THREE.Group();
      const sleigh = clone("prop_sleigh"); team.add(sleigh);
      for (let i = 0; i < 4; i++) { const d = clone("prop_deer"); d.position.set((i % 2 ? 0.55 : -0.55), 0, -2.2 - Math.floor(i / 2) * 1.6); d.rotation.y = Math.PI; team.add(d); }
      const lantern = new THREE.PointLight(0xffc887, 40, 14, 2); lantern.position.set(0, 1.6, -1.2); team.add(lantern);
      add(team);
      team.position.copy(pad);
      const gift = clone("prop_gift");
      const gs = 0.35 + 0.3 * tier;
      gift.scale.setScalar(gs);
      let dropped = false;
      const top = new THREE.Vector3((launch.x + target.x) / 2, 16 + tier * 2, (launch.z + target.z) / 2);
      const curve = new THREE.CatmullRomCurve3([pad, launch, top, target.clone().add(new THREE.Vector3(0, 6, 0)), new THREE.Vector3(target.x * 0.3, 18, target.z * 0.3), pad.clone().add(new THREE.Vector3(0, 6, 0)), pad]);
      const dur = 11000;
      acts.current.push({ start: now, dur, tick: (u) => {
        const p = curve.getPointAt(ease(u));
        const ahead = curve.getPointAt(Math.min(1, ease(u) + 0.01));
        team.position.copy(p);
        team.lookAt(ahead.x * 2 - p.x, ahead.y * 2 - p.y, ahead.z * 2 - p.z);
        team.rotateY(Math.PI);
        if (u > 0.05 && u < 0.92) focus(p, 26, 1500, 10);
        if (!dropped && u > 0.5) {
          dropped = true;
          add(gift);
          const g0 = p.clone(), g1 = target.clone().setY(target.y - 1.4 > 0 ? target.y - 1.4 : 0.1);
          acts.current.push({ start: performance.now(), dur: 1500, tick: (v) => { gift.position.lerpVectors(g0, g1, v * v); gift.rotation.y = v * 6; }, end: () => {
            fx.sparks.push({ at: 0, pos: [g1.x, g1.y + 0.3, g1.z], n: 60 * tier, color: 0xd6b26a });
            setTimeout(() => drop(gift), 2500);
          } });
          if ((e.usd ?? 0) > dayMaxBuy && (e.usd ?? 0) > 500 && !e.replay) {
            dayMaxBuy = e.usd ?? 0;
            for (let i = 0; i < 5; i++) fx.fireworks.push({ at: 0, pos: [target.x + (Math.random() - 0.5) * 8, 14 + Math.random() * 6, target.z + (Math.random() - 0.5) * 8], color: [0xd6b26a, 0xff5a4a, 0x5ff08a][i % 3] });
          }
        }
      }, end: () => drop(team) });
      return dur;
    }
    if (k === "sell" || k === "pool_sell") {
      const cave = A("cave_mouth");
      const tree = new THREE.Vector3(cave.x, 0, cave.z).normalize().multiplyScalar(4.2);
      const kr = add(clone("prop_krampus"));
      kr.scale.setScalar(1.1 + tier * 0.35);
      fx.caveTarget = 5;
      focus(new THREE.Vector3().lerpVectors(cave, tree, 0.5), 20, 9000, 7);
      let stole = false;
      const dur = 8500;
      acts.current.push({ start: now, dur, tick: (u) => {
        const go = u < 0.42 ? ease(u / 0.42) : u < 0.58 ? 1 : 1 - ease((u - 0.58) / 0.42);
        kr.position.lerpVectors(cave, tree, go);
        kr.position.y = Math.abs(Math.sin(u * 60)) * 0.12;
        const dir = u < 0.5 ? tree.clone().sub(cave) : cave.clone().sub(tree);
        kr.rotation.y = Math.atan2(dir.x, dir.z);
        if (u > 0.45 && !stole) {
          stole = true;
          fx.sparks.push({ at: 0, pos: [tree.x, 0.6, tree.z], n: 50 * tier, color: 0x5ff08a });
          if (fx.presents > 0) fx.presents -= 1;
        }
      }, end: () => { drop(kr); fx.caveTarget = 1.2; } });
      return dur;
    }
    if (k === "mint" || k === "create") {
      const s = A("conveyor_start"), t = A("conveyor_end");
      const gift = add(clone("prop_gift"));
      gift.scale.setScalar(0.55);
      focus(t, 17, 6000, 6);
      const pile = new THREE.Vector3(t.x, 0, t.z).normalize().multiplyScalar(2.3).setY(0.4);
      acts.current.push({ start: now, dur: 6000, tick: (u) => {
        if (u < 0.6) gift.position.lerpVectors(s, t, u / 0.6);
        else { const v = (u - 0.6) / 0.4; gift.position.lerpVectors(t, pile, ease(v)); gift.position.y += Math.sin(v * Math.PI) * 1.5; }
      }, end: () => { drop(gift); fx.presents += 0; } });
      if (k === "create") for (let i = 0; i < 8; i++) fx.fireworks.push({ at: 0, pos: [(Math.random() - 0.5) * 14, 16 + Math.random() * 8, (Math.random() - 0.5) * 14], color: [0xd6b26a, 0xff5a4a, 0x5ff08a][i % 3] });
      return 6000;
    }
    if (k === "redeem") {
      const p = new THREE.Vector3(0, 0, 6.6);
      const gift = add(clone("prop_gift"));
      focus(p, 14, 4500, 5);
      acts.current.push({ start: now, dur: 4200, tick: (u) => {
        gift.position.copy(p);
        gift.scale.setScalar(0.3 + Math.min(1, u * 2) * 0.6 * (u > 0.7 ? Math.max(0, 1 - (u - 0.7) * 3.3) : 1));
        gift.rotation.y = u * 4;
        if (u > 0.7 && !gift.userData.burst) { gift.userData.burst = true; fx.fireworks.push({ at: 0, pos: [p.x, 1.2, p.z], color: 0xd6b26a }); }
      }, end: () => drop(gift) });
      return 4200;
    }
    if (k === "harvest") {
      fx.bellSwing = 1;
      const top = A("tree_top");
      focus(new THREE.Vector3(0, 4, 0), 22, 6000, 8);
      const gifts: THREE.Object3D[] = [];
      for (let i = 0; i < 5; i++) {
        const g = add(clone("prop_gift")); g.scale.setScalar(0.4 + Math.random() * 0.3); gifts.push(g);
        const a = Math.random() * Math.PI * 2, r = 2 + Math.random() * 1.2;
        g.userData.to = new THREE.Vector3(Math.sin(a) * r, 0.45, Math.cos(a) * r);
        g.userData.delay = i * 0.12;
      }
      acts.current.push({ start: now, dur: 4000, tick: (u) => {
        for (const g of gifts) {
          const v = Math.max(0, Math.min(1, (u - g.userData.delay) / 0.6));
          g.position.lerpVectors(new THREE.Vector3(g.userData.to.x, top.y + 6, g.userData.to.z), g.userData.to, v * v);
          g.rotation.y = v * 5;
        }
      }, end: () => { gifts.forEach(drop); fx.presents += 1; } });
      fx.coinRain.push({ at: 0, pos: [0, top.y, 0] });
      return 4000;
    }
    if (k === "reward" || k === "harvest_leg") {
      const o = (e.tok && ORNAMENTS[e.tok]) || new THREE.Vector3(0, 6, 0);
      focus(o, 12, 3500, 2);
      fx.coinRain.push({ at: 0, pos: [o.x, o.y + 2.5, o.z] });
      return 3200;
    }
    if (k === "arb") {
      const piv = A("scale_pivot");
      const elf = add(clone("prop_elf"));
      elf.scale.setScalar(1.6);
      focus(piv, 12, 5000, 2);
      const from = piv.clone().setY(0).add(new THREE.Vector3(2.2, 0, 1.5));
      acts.current.push({ start: now, dur: 4800, tick: (u) => {
        elf.position.lerpVectors(from, piv.clone().setY(0).add(new THREE.Vector3(0.8, 0, 1)), Math.sin(u * Math.PI));
        elf.position.y = Math.abs(Math.sin(u * 22)) * 0.25;
        fx.scaleTilt *= 0.96;
      }, end: () => drop(elf) });
      return 4800;
    }
    if (k === "holder") {
      const st = get().state;
      const i = Math.max(0, (st?.sackHolders ?? []).findIndex((h) => h.address === e.wallet));
      const p = V(layout.plots[Math.min(i, layout.plots.length - 1)]?.p ?? [0, 0, 0]);
      focus(p, 12, 4500, 4);
      fx.fireworks.push({ at: 0, pos: [p.x, p.y + 7, p.z], color: 0xd6b26a });
      return 4000;
    }
    return 2500;
  }

  useEffect(() => { const off = onScene(run); return () => { off(); }; }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useFrame(() => {
    const now = performance.now();
    acts.current = acts.current.filter((a) => {
      const u = Math.min(1, (now - a.start) / a.dur);
      a.tick(u, now - a.start);
      if (u >= 1) { a.end?.(); return false; }
      return true;
    });
    if (now > busyUntil.current) {
      const e = nextScene();
      if (e) { busyUntil.current = now + 600; playScene(e); const d = lastDur(e); busyUntil.current = now + d * 0.75; }
    }
  });
  return <group ref={root} />;
}

// durations by kind (the director lets the next scene start a little before one ends)
function lastDur(e: Ev) {
  return ({ burn: 5200, buyback: 5200, buy: 9000, pool_buy: 9000, sell: 8500, pool_sell: 8500, mint: 6000, create: 6000, redeem: 4200, harvest: 4000, reward: 3200, harvest_leg: 2000, arb: 4800, holder: 4000 } as Record<string, number>)[e.kind] ?? 2500;
}
function hashStr(s: string) { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return h; }

// ------------------------------------------------------------------ captions (what Santa says, in writing, for every scene)
export function lineFor(e: Ev): { who: "santa" | "elf" | "krampus"; text: string } {
  const w = e.wallet ? short(e.wallet) : "someone";
  const sym = e.sym ?? "a token";
  const d = usd(e.usd);
  switch (e.kind) {
    case "burn": return { who: "santa", text: `Ho ho ho! ${w} just burned ${amount(e.amt)} ${sym} (${d}). Into the furnace it goes.` };
    case "buyback": return { who: "santa", text: `The house burns again: Montra bought back and burned ${amount(e.amt)} MONTRA (${d}).` };
    case "buy": return { who: "santa", text: tierOf(e.usd) === 3 ? `Whale on the rooftops! ${w} bought ${d} of ${sym}.` : `${w} bought ${d} of ${sym}. A gift for the chimney.` };
    case "sell": return { who: "krampus", text: tierOf(e.usd) === 3 ? `${w} dumped ${d} of ${sym}. Coal. A whole sack of coal.` : `${w} sold ${d} of ${sym}. Krampus takes a present back.` };
    case "pool_buy": return { who: "santa", text: `${w} bought ${d} of ${sym} in its pool.` };
    case "pool_sell": return { who: "krampus", text: `${w} sold ${d} of ${sym} into its pool.` };
    case "mint": return { who: "santa", text: `A new sack is packed: ${w} minted ${amount(e.amt)} ${sym} (${d}).` };
    case "create": return { who: "santa", text: `Santa's Sack is born. Ho ho hold.` };
    case "redeem": return { who: "elf", text: `${w} opened ${amount(e.amt)} ${sym} early (${d}). Every token inside comes out.` };
    case "harvest": return { who: "santa", text: `The bell rings: rewards collected for every holder of the sack.` };
    case "harvest_leg": return { who: "elf", text: `${sym} paid the sack ${d} in rewards.` };
    case "reward": return { who: "elf", text: `${sym} just paid its holders ${d}.` };
    case "arb": return { who: "elf", text: `A sneaky elf levelled the scale: pool price back to what the sack holds.` };
    case "holder": return { who: "santa", text: `Welcome to the North Pole, ${w}. A new light on holder hill.` };
    case "lp_add": return { who: "elf", text: `${w} added liquidity to the sack's pool.` };
    case "lp_remove": return { who: "elf", text: `Liquidity left the sack's pool.` };
    default: return { who: "elf", text: `${e.kind} · ${sym} ${d}` };
  }
}
function caption(e: Ev) { set({ caption: { ...lineFor(e), ev: e, at: Date.now() } }); }
