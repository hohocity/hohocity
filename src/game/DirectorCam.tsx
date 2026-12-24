// Watch mode's camera. It flies to each chain event's shot; between events it tours the set pieces, each with a card
// saying what real number drives it. Cut across town instead of travelling through buildings.
import { useFrame, useThree } from "@react-three/fiber";
import { useRapier } from "@react-three/rapier";
import { useRef } from "react";
import * as THREE from "three";
import { get, usd } from "../data";
import { cue, director } from "./director";
import { live,hud } from "./state";
import { ANCHOR, PLOTS, height } from "./world";
import { pile } from "./Events";

type Stop = { at: () => THREE.Vector3; dist: number; h: number; card: () => { kicker: string; title: string; text: string } };
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const A = (k: string, dy = 0) => () => { const a = ANCHOR(k); return a ? V(a.p[0], a.p[1] + dy, a.p[2]) : V(0, 0, 0); };

const previewCity=new URLSearchParams(location.search).has("city");
const townWalk:Stop={at:()=>V(0,3,29),dist:15,h:0,card:()=>({
  kicker:"Montra • Old Town",title:"Market Lane",text:"Six market stalls, the arcade on Carnival Row and the last delivery of the day."
})};
const EXCHANGE:Stop={at:A("depot",4.6),dist:15,h:-1.2,card:()=>({
  kicker:"The SACK Exchange",title:"Every trade starts here",text:"Buy, sell or build a basket of Montra coins. Press B or tap Trade."
})};
const TOUR: Stop[] = [
  { at: () => V(0, 5.35, -25), dist: 17.5, h: -2.3, card: () => ({kicker:"Montra Railways", title:"The North Pole Express",text:"The mail train crosses Factory Road between the exchange and the furnace."}) },
  townWalk,
  EXCHANGE,
  { at: () => V(0, 9, 0), dist: 30, h: 4, card: () => { const s = get().state; const n=s?.sack?.holders; return {kicker:"The Giant Tree",title:n==null?"Be the next light":n.toLocaleString("en-US")+(n===1?" light":" lights"),text:"Each SACK holder lights the tree. Be the next light."}; } },
  { at: A("ferris"), dist: 22, h: -3, card: () => ({ kicker: "The Ferris wheel", title: usd(get().state?.ambient.vol24Usd), text: "It turns with the basket's trading volume over the last 24 hours." }) },
  { at: A("shop", 2), dist: 13, h: 2, card: () => ({ kicker: "Santa's Sack Shop", title: "Six tokens in a sack", text: "Visit the exchange to explore the basket and watch the factory pack a share." }) },
  { at: A("furnace_mouth", 2), dist: 14, h: 3, card: () => { const a = get().state?.ambient; return { kicker: "The Furnace", title: `${a?.burnsLastHour ?? 0} burns this hour`, text: `${usd(a?.burnsLastHourUsd)} of tokens burned. Every burn is a cart of coal.` }; } },
  { at: A("carousel", 1.5), dist: 12, h: 2, card: () => ({ kicker: "The carousel", title: `${get().state?.ambient.traders1h ?? 0} traders this hour`, text: "It spins while anyone trades the basket." }) },
  EXCHANGE,
  { at: () => { const p = PLOTS[4] ?? PLOTS[0]; return V(p.x, p.y + 2, p.z); }, dist: 24, h: 8, card: () => ({ kicker: "Holder hill", title: "The biggest holders live here", text: "Each cottage belongs to a wallet. Santa's sleigh delivers to it on buys of $10 or more." }) },
  { at: A("scale_pivot"), dist: 11, h: -1, card: () => { const p = get().state?.sack?.pool?.premiumBps; return { kicker: "The giant scale", title: p == null ? "Level" : `${(p / 100).toFixed(2)}% ${p >= 0 ? "premium" : "discount"}`, text: "It tips with the SACK pool price against what a share holds." }; } },
  { at: () => V(0, 1.5, 0), dist: 14, h: 4, card: () => ({ kicker: "Under the tree", title: `${pile.n} presents`, text: "Every harvest adds presents. Keep an eye out for Krampus." }) },
  { at: A("conveyor_end", 1), dist: 10, h: 2, card: () => ({ kicker: "The toy factory", title: "Gold in, gifts out", text: "Each mint sends ingots down the conveyor and wraps a new share." }) },
];

export function DirectorCam() {
  const { camera } = useThree();
  const tour = useRef(previewCity?1:0);
  const walk=useRef<typeof director.shot>(null);
  const arrival=useRef<typeof director.shot>(null);
  const still=useRef(matchMedia("(prefers-reduced-motion: reduce)").matches);
  const look = useRef(new THREE.Vector3(0, 6, 0));
  const angle = useRef(0);
  const { world, rapier } = useRapier();
  const lastShot = useRef<unknown>(null);
  /** how far the camera can back off from the target along an angle before a wall */
  const clear = (t: THREE.Vector3, a: number, dist: number, h: number) => {
    // start the test a few metres out, so the target's own collider (the tree, a stall) doesn't count as a wall
    const d = new THREE.Vector3(Math.sin(a) * dist, h, Math.cos(a) * dist); const len = d.length(); d.normalize();
    const skip = Math.min(4, len * 0.3);
    const o = { x: t.x + d.x * skip, y: t.y + 0.5 + d.y * skip, z: t.z + d.z * skip };
    const hit = world.castRay(new rapier.Ray(o, d), len - skip, true);
    return hit ? (skip + hit.timeOfImpact) / len : 1;
  };
  useFrame((st, dtRaw) => {
    const dt = Math.min(dtRaw, 1 / 20);
    if(!hud().ready){camera.position.set(0,2.85,-8.8);camera.lookAt(0,5,-26);return;}
    const now = performance.now();
    if (!director.shot || now > director.shot.until) {
      const s = TOUR[tour.current++ % TOUR.length];
      const rail=s===TOUR[0];
      if(s===townWalk&&previewCity)director.tourUntil=now+22000;
      if(rail && new URLSearchParams(location.search).has("rail"))director.tourUntil=now+13400;
      cue(s.at(), {dist:s.dist,height:s.h,dur:rail?13400:s===townWalk?22000:8000,card:s.card(),orbit:rail?0:.05});
      arrival.current=rail?director.shot:null;
      walk.current=s===townWalk?director.shot:null;
    }
    const shot = director.shot!;
    angle.current += shot.orbit * dt;
    const age = (now - director.since) / 1000;
    const fresh = lastShot.current !== shot;
    if(shot===walk.current){
      // Three street-level tracking shots. Keep the lens below the wires
      // and avoid both the centre lamp on Carnival Row and the stall roofs.
      const lens=camera as THREE.PerspectiveCamera;
      const t=still.current?2.1:age;
      const portrait=lens.aspect<1;
      if(t<8.75){
        const u=t/8.75;
        lens.fov=(portrait?76:64)-7*u;
        camera.position.set(.32-1.15*Math.sin(u*Math.PI),1.45+.46*u,10.8+12.7*u);
        look.current.set(.48,6.34+.77*u,37.5);
      }else if(t<14.75){
        const u=(t-8.75)/6;
        lens.fov=portrait?71:58;
        camera.position.set(22.29+9.26*u,1.47+.21*u,1.35+.61*u);
        look.current.set(32.65+3.66*u,3.7-.35*u,-4.81);
      }else{
        const u=(t-14.75)/7.25;
        lens.fov=(portrait?75:61)-4*u;
        camera.position.set(.86-1.48*u,1.65+.71*u,35.53-11.25*u);
        look.current.set(-.34,6.32+2.4*u,4);
      }
      lens.updateProjectionMatrix();
      camera.lookAt(look.current);
      live.player.copy(camera.position).setY(0);
      lastShot.current=shot;
      return;
    }
    if(shot===arrival.current){
      // Stay below the lamp wire at the square before rising to meet the
      // returning tram. Keep the lens outside the covered platforms.
      const lens=camera as THREE.PerspectiveCamera;
      const t=still.current?0:THREE.MathUtils.smoothstep(age,.25,13.4);
      const lift=THREE.MathUtils.smoothstep(t,.38,.98);
      lens.fov=(lens.aspect<1?72:59)-7*t;
      lens.updateProjectionMatrix();
      camera.position.set(-.48-.95*Math.sin(t*Math.PI),1.65+2.55*lift,-6.85-13.45*t);
      look.current.set(.22+1.15*Math.sin(t*Math.PI),3.53+3.98*lift,-27.6);
      camera.lookAt(look.current);
      live.player.copy(camera.position).setY(0);
      lastShot.current=shot;
      return;
    }
    if (fresh) {
      // a new shot: start from the side facing the open square, then search round for the clearest view
      lastShot.current = shot;
      const r = Math.hypot(shot.target.x, shot.target.z);
      const base = shot.yaw ?? (r < 3 ? Math.atan2(camera.position.x, camera.position.z) : Math.atan2(-shot.target.x, -shot.target.z));
      let best = base, bc = -1;
      for (let i = 0; i < 12; i++) {
        const a = base + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.35;
        const c = clear(shot.target, a, shot.dist, shot.height);
        if (c > bc + 0.02) { bc = c; best = a; }
        if (c >= 0.999) break;
      }
      angle.current = best;
    }
    const lens=camera as THREE.PerspectiveCamera;
    const eased=THREE.MathUtils.smoothstep(age,0,Math.max(.1,(shot.until-director.since)/1000));
    const focal=(lens.aspect<1?60:50)-(shot.dist<13?3:1.5)*eased;
    if(Math.abs(focal-lens.fov)>.01){lens.fov=focal;lens.updateProjectionMatrix();}
    const room = clear(shot.target, angle.current, shot.dist, shot.height);
    const following = shot.follow !== undefined;
    const dist = Math.max(1.8, shot.dist * room * (1-.06*eased) - .45);
    const want = V(shot.target.x + Math.sin(angle.current) * dist, 0, shot.target.z + Math.cos(angle.current) * dist);
    want.y = Math.max(height(want.x, want.z) + 1.6, shot.target.y + shot.height * (dist / shot.dist));
    const cut = fresh && (shot.yaw != null || camera.position.distanceTo(want) > 6);
    const k = cut ? 1 : 1 - Math.exp(-dt * (following ? 13 : age < 2.5 ? 4 : 2));
    camera.position.lerp(want, k);
    look.current.lerp(shot.target, cut ? 1 : 1 - Math.exp(-dt * (following ? 16 : 6)));
    camera.lookAt(look.current);
    live.player.copy(shot.target).setY(height(shot.target.x, shot.target.z));
    void st;
  });
  return null;
}
