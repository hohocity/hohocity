// Game state: fast mutable values read every frame (player position, targets) plus a small store the HUD subscribes to
// (toasts, prompt, quest, menu). Toasts are the short Christmas messages; nothing here is a box of text on screen.
import { useSyncExternalStore } from "react";
import * as THREE from "three";

export const sled:{run:import("./MiniGames").SledRun|null}={run:null};
export const live = {
  player: new THREE.Vector3(0, 0, 100),
  rideLook:false,playerYaw: 0,
  customers:[] as THREE.Vector3[],
  camYaw: 0,
  travel:null as null|{x:number;z:number;name:string;yaw:number},
  warp:null as null|{x:number;z:number;yaw:number},
  press:0,
  cinematic:false,
  constrained:false,
  deliveries:[] as {hash:string;symbol:string;account:string}[],
  rail:{riding:false,x:0,time:0},
  carousel: Array.from({length:8},()=>({p:[0,0,0] as [number,number,number],yaw:0})),
  /** world-space things the player can walk up to and press E on */
  interactables: new Map<string, { pos: THREE.Vector3; label: string; act: () => void; r?: number }>(),
  /** markers on the minimap */
  markers: new Map<string, { x: number; z: number; kind: string; label?: string }>(),
  /** snowball hit test: things that react to a snowball (Krampus) */
  targets: new Map<string, { pos: THREE.Vector3; r: number; hit: () => void }>(),
};

if (typeof window !== "undefined") (window as unknown as { __live: typeof live }).__live = live;

export type Toast = { id: number; who: "santa" | "elf" | "krampus" | "you" | "town"; title: string; text?: string; at: number; kind?: string; replay?: boolean };
type HudState = {
  /** the GPU context is away: the loop is held */
  recovering:boolean;
  /** has been inside the SACK Exchange, in this or an earlier visit */
  found:boolean;
  /** the panorama covers the stage while the town is redrawn */
  veil:boolean;
  inside:boolean;
  speech:{name:string;text:string;at:number}|null;
  stall: string | null; packing: number; toasts: Toast[]; prompt: string | null; quest: string; menu: string | null; started: boolean; char: string;
  name: string; caught: number; chased: number; opened: number; mapOpen: boolean; ready: boolean; banner: { title: string; text: string; at: number } | null;
};
let H: HudState = {
  recovering:false,veil:false,found:typeof localStorage!=="undefined"&&!!localStorage.getItem("np.exchange"),
  inside:false,
  speech:null,
  stall:null, packing:0, toasts: [], prompt: null, quest: "Explore the town. Santa's sleigh drops a gift on buys of $10 or more.", menu: null, started: false,
  char: (()=>{const saved=typeof localStorage!=="undefined"&&localStorage.getItem("np.char");
    return saved&&["man","woman","man2","tailor"].includes(saved)?saved:"woman";})(),
  name: (typeof localStorage !== "undefined" && localStorage.getItem("np.name")) || "",
  caught: 0, chased: 0, opened: 0, mapOpen: false, ready: false, banner: null,
};
const subs = new Set<() => void>();
export function foundExchange(){
  if(H.found)return;
  try{localStorage.setItem("np.exchange","1")}catch{}
  setHud({found:true});
}
export function hall(inside:boolean){
  if(inside)foundExchange();
  live.warp=inside?{x:0,z:204.1,yaw:0}:{x:-5.6,z:-14.6,yaw:Math.PI+.32};
  setHud({inside,mapOpen:false,speech:null,prompt:null});
}
export function hud() { return H; }
export function setHud(p: Partial<HudState>) { H = { ...H, ...p }; subs.forEach((f) => f()); }
export function useHud<T>(sel: (s: HudState) => T): T {
  return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => sel(H), () => sel(H));
}
let tid = 0;
export function toast(t: Omit<Toast, "id" | "at">) {
  const x = { ...t, id: ++tid, at: Date.now() };
  setHud({ toasts: [x, ...H.toasts].slice(0, 3) });
  setTimeout(() => setHud({ toasts: H.toasts.filter((y) => y.id !== x.id) }), 5200);
}
export function banner(title: string, text: string) { setHud({ banner: { title, text, at: Date.now() } }); }
