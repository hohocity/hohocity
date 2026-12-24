// Mini-games around the town: target practice in the snowball arena, the sled race down the hill through six gates,
// and the daily gift hunt (five presents hidden in new places every UTC day).
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { live, setHud, toast } from "./state";
import { ANCHOR, COLLIDERS, LAKE, GATES, TARGETS, height, onStreet, rng } from "./world";
import { useProp } from "./Town3";
import { sfx } from "./audio";

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

// ------------------------------------------------------------------ target practice: hit all five in 30 seconds
function Targets() {
  const src = useProp("target");
  const boards = useMemo(() => TARGETS.map(() => src.clone(true)), [src]);
  const round = useRef<{ t0: number; hit: Set<number> } | null>(null);
  const timer = useRef(0);
  const down = useRef<number[]>(TARGETS.map(() => 0));
  useEffect(() => {
    TARGETS.forEach((t, i) => {
      live.targets.set("tgt" + i, {
        pos: V(t.p[0], t.p[1], t.p[2]), r: 0.6,
        hit: () => {
          if (down.current[i] > performance.now() || (round.current && performance.now()-round.current.t0>=30000)) return;
          down.current[i] = performance.now() + (round.current ? 1e9 : 2500);
          if (round.current) {
            round.current.hit.add(i);
            if (round.current.hit.size === TARGETS.length) {
              const s = (performance.now() - round.current.t0) / 1000;
              toast({ who: "elf", title: "Bullseye x5", text: `${s.toFixed(1)} seconds. The elves are impressed.` });
              round.current = null; down.current = TARGETS.map(() => performance.now() + 1500);
              setHud({ quest: "Target practice done. Try the sled race on the hill to the west." });
            }
          }
        },
      });
    });
    const a = ANCHOR("arena");
    if (a) live.interactables.set("arena", {
      pos: V(a.p[0], a.p[1] + 1, a.p[2]), r: 5, label: "Start target practice · 30 s",
      act: () => {
        if(round.current)return;
        round.current = { t0: performance.now(), hit: new Set() }; down.current = TARGETS.map(() => 0);
        toast({ who: "elf", title: "Target practice", text: "Five targets, thirty seconds. Click to throw." });
        timer.current = 0;
      },
    });
    return () => { TARGETS.forEach((_, i) => live.targets.delete("tgt" + i)); live.interactables.delete("arena"); };
  }, []);
  useFrame(() => {
    const now = performance.now();
    if(round.current && sled.run){round.current=null;down.current.fill(0);}
    const r=round.current;
    if(r){
      const left = Math.ceil(30-(now-r.t0)/1000);
      if(left<=0){
        toast({who:"elf",title:"Time's up",text:`${r.hit.size} of 5. Press E to try again.`});
        setHud({quest:"Target practice ended. Start another round in the arena."});
        round.current=null;down.current.fill(0);
      } else if(now>=timer.current){
        timer.current=now+100;
        setHud({quest:`Target practice    ${r.hit.size}/5   ·   ${left}s remaining`});
      }
    }
    boards.forEach((b, i) => {
      const t = TARGETS[i];
      const isDown = down.current[i] > now;
      b.position.set(t.p[0], t.p[1], t.p[2]);
      b.rotation.set(THREE.MathUtils.lerp(b.rotation.x, isDown ? -Math.PI / 2 : 0, 0.2), Math.PI, 0);
    });
  });
  return <>{boards.map((b, i) => <primitive key={i} object={b} />)}</>;
}

// ------------------------------------------------------------------ the sled race
export type SledRun = { t0: number; pos: THREE.Vector3; vel: THREE.Vector3; gate: number; passed: number; done: boolean };
import {sled} from "./state";
export {sled};
function SledStart() {
  useEffect(() => {
    const a = ANCHOR("sled_start"); if (!a) return;
    live.interactables.set("sled", {
      pos: V(a.p[0], a.p[1], a.p[2]), r: 4, label: "Ride a sled down the hill",
      act: () => {
        if(sled.run)return;
        sled.run = { t0: performance.now(), pos: V(a.p[0], a.p[1], a.p[2]), vel: V(4, 0, 0), gate: 0, passed: 0, done: false };
        toast({ who: "elf", title: "Sled race", text: "Steer with A and D through the six gates. Go!" });
        setHud({quest:"Sled hill   ·   Steer through the six gates"});
        sfx("sleigh");
      },
    });
    return () => { live.interactables.delete("sled"); };
  }, []);
  return null;
}
/** one physics step of the sled: gravity along the slope, steering, drag, gates. Called by the Player. */
export function stepSled(dt: number, steer: number) {
  const r = sled.run; if (!r || r.done) return;
  const p=r.pos;
  const slope = height(p.x-.5,p.z)-height(p.x+.5,p.z);
  // Five metres between gates. Keep lateral steering responsive at top speed.
  r.vel.x=THREE.MathUtils.clamp(r.vel.x+(slope*9-r.vel.x*.49)*dt,3.8,6.6);
  r.vel.z=THREE.MathUtils.damp(r.vel.z,THREE.MathUtils.clamp(steer,-1,1)*7.7,12,dt);
  const prevX=p.x;
  p.x+=r.vel.x*dt;
  p.z=THREE.MathUtils.clamp(p.z+r.vel.z*dt,-5,5);
  p.y=height(p.x,p.z);
  const g = GATES[r.gate];
  if (g && prevX < g.p[0] && p.x >= g.p[0]) {
    if (Math.abs(p.z - g.p[2]) < g.w / 2 + 0.4) { r.passed++; sfx("bell", 42); } else sfx("splat");
    r.gate++;
    setHud({quest:`Sled hill   ·   ${r.passed} cleared   ·   ${GATES.length-r.gate} gates left`});
  }
  if (p.x > -14) {
    r.done = true;
    const s = (performance.now() - r.t0) / 1000;
    toast({ who: "elf", title: r.passed === GATES.length ? "Clean run!" : "Down the hill", text: `${r.passed} of ${GATES.length} gates · ${s.toFixed(1)} s` });
    setHud({quest:`Sled hill   ·   ${r.passed} of ${GATES.length} gates in ${s.toFixed(1)} s`});
    setTimeout(() => { if(sled.run===r)sled.run = null; }, 500);
  }
}

// ------------------------------------------------------------------ the daily gift hunt
function dayKey() { return new Date().toISOString().slice(0, 10); }
function huntSpots() {
  const d = dayKey(); let seed = 0; for (const c of d) seed = seed * 31 + c.charCodeAt(0);
  const R = rng(seed); const out: THREE.Vector3[] = [];
  for (let k = 0; k < 400 && out.length < 5; k++) {
    const a = R() * Math.PI * 2, r = 18 + R() * 44, x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (onStreet(x,z) || ((x-LAKE.x)/LAKE.rx)**2+((z-LAKE.z)/LAKE.rz)**2 < 1) continue;
    if(COLLIDERS.some(({c,half,yaw})=>{
      const dx=x-c[0],dz=z-c[2],cs=Math.cos(yaw),sn=Math.sin(yaw);
      return Math.abs(dx*cs-dz*sn)<half[0]+1.1 && Math.abs(dx*sn+dz*cs)<half[2]+1.1;
    })) continue;
    if(Math.abs(height(x-1,z)-height(x+1,z))+Math.abs(height(x,z-1)-height(x,z+1))>1.3) continue;
    if (out.some((o) => o.distanceTo(V(x, 0, z)) < 15)) continue;
    out.push(V(x, height(x, z), z));
  }
  return out;
}
function GiftHunt() {
  const src = useProp("gift");
  const spots = useMemo(huntSpots, []);
  const [found, setFound] = useState<number[]>(() => JSON.parse(localStorage.getItem("np.hunt." + dayKey()) ?? "[]"));
  const gifts = useMemo(() => spots.map(() => { const g = src.clone(true); g.scale.setScalar(0.42); return g; }), [src, spots]);
  useEffect(() => {
    spots.forEach((p, i) => {
      if (found.includes(i)) return;
      live.interactables.set("hunt" + i, {
        pos: p.clone().setY(p.y + 0.4), r: 2.2, label: "Open the hidden present",
        act: () => {
          const f = [...found, i]; setFound(f); localStorage.setItem("np.hunt." + dayKey(), JSON.stringify(f));
          sfx("unwrap");
          if (f.length === 5) { toast({ who: "santa", title: "All five found", text: "New hiding places tomorrow." }); }
        },
      });
    });
    return () => spots.forEach((_, i) => live.interactables.delete("hunt" + i));
  }, [found, spots]);
  useFrame((st) => {
    gifts.forEach((g, i) => {
      g.visible = !found.includes(i);
      const p = spots[i];
      g.position.set(p.x, p.y + 0.05 + Math.abs(Math.sin(st.clock.elapsedTime * 2 + i)) * 0.12, p.z);
      g.rotation.y = st.clock.elapsedTime * 0.6 + i;
    });
  });
  useEffect(() => { setHud({ quest: `Daily gift hunt: ${found.length} of 5 hidden presents found. They glint in the snow.` }); }, [found.length]);
  return <>{gifts.map((g, i) => <primitive key={i} object={g} />)}</>;
}

/** the sled under the rider while a run is on */
function SledRider() {
  const src = useProp("sled");
  const s = useMemo(() => src.clone(true), [src]);
  useFrame(() => {
    const r = sled.run; s.visible = !!r; if (!r) return;
    s.position.copy(r.pos); s.position.y+=.035;
    const slope=height(r.pos.x+.5,r.pos.z)-height(r.pos.x-.5,r.pos.z);
    s.rotation.set(0, Math.atan2(-r.vel.z*.4, r.vel.x), Math.atan(slope),"YZX");
  });
  return <primitive object={s} />;
}

export function MiniGames() {
  return <><Targets /><SledStart /><SledRider /><GiftHunt /></>;
}
