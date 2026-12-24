// The map, v3: everything comes from the Blender build (blender/town3.py -> public/game/town/layout.json), so the
// baked town, the physics, the NPC paths, the chain-event set pieces and the minimap agree to the centimetre.
// three.js space: x east, z south, y up. One unit = one metre. The town is ~140 m across.
import {blocks,body,furniture} from "./blocks";
import layoutJson from "../../public/game/town/layout.json";

type V3 = [number, number, number];
type Layout = {
  anchors: Record<string, { p: V3; yaw?: number }>;
  colliders: { c: V3; half: V3; yaw: number }[];
  lamps: V3[];
  plots: { p: V3; yaw: number }[];
  pines: { p: V3; s: number; k: number }[];
  stalls: { kind: string; p: V3; yaw: number }[];
  paths: { pts: [number, number][]; w: number }[];
  train: V3[];
  targets: { p: V3; yaw: number }[];
  gates: { p: V3; w: number }[];
  windows: V3[];
  heights: { n: number; size: number; h: number[] };
  benches: { p: V3; yaw: number }[];
  rink: { c: V3; rx: number; ry: number };
};
export const LAYOUT = layoutJson as unknown as Layout;

export const MAP = 72; // half size of the playable town (metres); the forest rim beyond

/** deterministic random */
export function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

const HN = LAYOUT.heights.n, HS = LAYOUT.heights.size, HH = LAYOUT.heights.h;
/** ground height at (x, z): bilinear over the exported grid (the same samples as the physics heightfield) */
export function height(x: number, z: number) {
  if(z>180)return 0;
  const fx = Math.min(HN - 1e-4, Math.max(0, ((x + HS / 2) / HS) * HN));
  const fz = Math.min(HN - 1e-4, Math.max(0, ((z + HS / 2) / HS) * HN));
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
  const at = (a: number, b: number) => HH[a * (HN + 1) + b];
  return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
}

// ------------------------------------------------------------------ lanes (polylines) and the square
export type P2 = [number, number];
export const SQUARE = { x: 0, z: 0, r: 15 };
const LANE_NAMES = ["Market Lane", "Factory Road", "Carnival Row", "Sled Path", "Furnace Lane", "Stable Lane", "Rink Walk", "Arena Way"];
export const STREETS: { name: string; pts: P2[]; w: number }[] = LAYOUT.paths.map((p, i) => ({ name: LANE_NAMES[i] ?? "Lane", pts: p.pts, w: p.w }));
const RINK = LAYOUT.rink;
export const LAKE = { x: RINK.c[0], z: RINK.c[2], rx: RINK.rx + 1, rz: RINK.ry + 0.8 };

export function distToSeg(px: number, pz: number, a: P2, b: P2) {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (pz - a[1]) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(px - (a[0] + dx * t), pz - (a[1] + dz * t));
}
export function onStreet(x: number, z: number) {
  if (Math.hypot(x, z) < SQUARE.r) return 1;
  for (const s of STREETS) if (distToSeg(x, z, s.pts[0], s.pts[1]) < s.w / 2) return 1;
  return 0;
}

// ------------------------------------------------------------------ landmarks (what the chain events and the director use)
export type Landmark = { id: string; name: string; x: number; z: number; yaw: number; r: number; y: number };
// Put the live foundry on the north square. Keep the distant chimney works
// in the bake. All event shots, the map and light spill share these coordinates.
const works=LAYOUT.anchors;
const yaw=-.09;
const track=(d:number,y:number)=>({p:[7.19+d*Math.sin(yaw),y,-17.86+d*Math.cos(yaw)] as V3,yaw});
const A: Layout["anchors"]={
  ...works, mail:{p:[-2.4,0,-16.3]},cityRail:{p:[3.2,0,-21.2]},terminal:{p:[0,height(0,63),63]}, furnace_mouth:track(0,.85),cart_start:track(9.4,.07),cart_end:track(.4,.07),
  furnace_smoke:{p:[8.91,10.4,-20.78]},depot:{p:[-6.63,0,-18.14]},station:{p:[-5.44,0,-25.89]}
};
const L = (id: string, name: string, anchor: string, r: number, dx = 0, dz = 0): Landmark => {
  const a = A[anchor] ?? { p: [0, 0, 0] as V3 };
  return { id, name, x: a.p[0] + dx, z: a.p[2] + dz, y: a.p[1], yaw: a.yaw ?? 0, r };
};
export const LANDMARKS: Landmark[] = [
  L("rail","Express tickets","station",2.5),
  L("depot","SACK Exchange","depot",3),
  L("tree", "The Giant Tree", "tree", 5),
  L("factory", "Toy Factory", "factory", 8),
  L("furnace", "The Furnace", "furnace_mouth", 6),
  L("port", "Sleigh Port", "mail", 2),
  L("loop","Aurora tickets","cityRail",2),
  L("terminal","Aurora Station","terminal",3),
  L("stable", "Reindeer Stable", "stable", 6),
  L("cave", "Krampus' Cave", "cave_mouth", 6),
  L("workshop", "Elf Workshop", "scale_pivot", 4),
  L("post", "Post Office", "mailbox", 4),
  L("bell", "Bell Tower", "bell", 4),
  L("lake", "Ice Rink", "tree", 10, LAKE.x, LAKE.z),
  L("sled", "Sled Hill", "sled_start", 8),
  L("hill", "Holder Hill", "hill", 12),
  L("market", "Christmas Market", "tree", 8, 0, 26),
  L("shop", "Santa's Sack Shop", "shop", 5),
  L("carnival", "Carnival", "ferris", 10),
  L("arena", "Snowball Arena", "arena", 8),
];
export const LM = Object.fromEntries(LANDMARKS.map((l) => [l.id, l])) as Record<string, Landmark>;
LM.lake.x = LAKE.x; LM.lake.z = LAKE.z; LM.lake.y = RINK.c[1];
export const ANCHOR = (k: string) => A[k];
export const SPAWN: [number, number, number] = [-.76, height(-.76, -11.34) + 1.05, -11.34];

// ------------------------------------------------------------------ dressing lists
export type House = { x: number; z: number; yaw: number; w: number; d: number; floors: number; style: "plaster" | "brick"; seed: number; chimney: boolean };
export const HOUSES: House[] = [];
export const STALLS = LAYOUT.stalls.map((s) => ({ kind: s.kind, x: s.p[0], z: s.p[2], yaw: s.yaw }));
// Leave the chase camera a clear run behind the sled launch.
// Blender planted each in-town fir with a 90 cm trunk collider.
export const OLD_FIRS=LAYOUT.colliders.filter(o=>o.half[0]===.45&&o.half[2]===.45&&o.half[1]===3);
const newBuildings=blocks.flat().map(body);
const streetFirs=OLD_FIRS.filter(({c:[x,,z]})=>!newBuildings.some(b=>{
  const dx=x-b.c[0],dz=z-b.c[2],c=Math.cos(b.yaw),s=Math.sin(b.yaw);
  return Math.abs(c*dx-s*dz)<b.half[0]+.85&&Math.abs(s*dx+c*dz)<b.half[2]+.85;
})).map(({c:[x,,z]})=>({x,z,y:height(x,z)-.03,s:.81+.2*Math.abs(Math.sin(x+z)),k:1}));
export const PINES = LAYOUT.pines.filter(({p})=>!(p[0]<-47 && p[0]>-55 && Math.abs(p[2])<3)).map((p) => ({ x: p.p[0], z: p.p[2], y: p.p[1], s: p.s, k: p.k })).concat(streetFirs).filter(({x,z})=>Math.abs(Math.hypot(x,z)-70)>3.9 && !(Math.abs(x)<5.7 && z>58 && z<75));
export const LAMPS: P2[] = LAYOUT.lamps.map((l) => [l[0], l[2]]);
export const LAMPS3 = LAYOUT.lamps;
export const PLOTS = LAYOUT.plots.map((p) => ({ x: p.p[0], y: p.p[1], z: p.p[2], yaw: p.yaw }));
export const BENCHES = LAYOUT.benches;
export const TARGETS = LAYOUT.targets;
export const GATES = LAYOUT.gates;
export const TRAIN = LAYOUT.train;
// Use the final planting list so removed trees never leave invisible walls.
export const TRUNKS=PINES.filter(({x,z})=>Math.hypot(x,z)<85);
export const railRadius=70, railSpans=48;
function solid(x:number,y:number,z:number,w:number,h:number,d:number,yaw=0){
  return {c:[x,y,z] as V3,half:[w,h,d] as V3,yaw};
}
export const railBodies=[
  ...Array.from({length:railSpans},(_,i)=>{
    const a=i*2*Math.PI/railSpans;
    return solid(railRadius*Math.sin(a),6.15,railRadius*Math.cos(a),.54,7.4,1.1,a);
  }),
  solid(3.2,.58,-22.62,1.29,.62,.48),
  solid(0,2,66.6,1.49,2.6,.47),
  ...[-1,1].flatMap(s=>[
    solid(3.2+1.25*s,1.54,-22.62,.086,1.6,.105),
    solid(-2.42+s*1.04,1.38,-22.03,.06,1.42,.06),
    solid(s*3.82,7,73,.64,7.5,1.34),
    solid(s*3.8,1.9,62.6,.24,2.6,.24),
    solid(s*3.8,1.9,66.6,.24,2.6,.24),
    solid(s*2.67,1.8,66.6,1.14,2.5,.21)
  ])
];
export const COLLIDERS = [...LAYOUT.colliders.filter(o=>!OLD_FIRS.includes(o)),...newBuildings,...furniture,...railBodies];
export const WINDOWS = LAYOUT.windows;

// ------------------------------------------------------------------ the walk graph for townsfolk: lane centre lines
export const WALK: P2[][] = STREETS.map((s) => s.pts);
