// The North Pole's data: one feed on the FADE VPS (state, events, boards) plus the SSE stream of live events.
import basket from "./basket.json";
import config from "./elysium.json";
import { sceneEvent, fresh, eventKey } from "./game/sceneRules";
import { useSyncExternalStore } from "react";

const onVps = typeof location !== "undefined" && (location.hostname.endsWith("sslip.io")||/^(www\.)?hohocity\.xyz$/.test(location.hostname));
export const FEED = onVps ? "/api/np" : "https://hohocity.xyz/api/np";

export type Leg = {
  s: string; a: string; w: number; claim: boolean; reward: boolean; units: string; decimals: number;
  priceUsd?: number; mcapUsd?: number; vol24hUsd?: number; holders?: number; change24hPct?: number; feePips?: number;
  recipientKind?: string; quote?: { s: string; usd: number; decimals: number; a: string } | null; img?: string;
};
export type Ev = {
  id: number; t: number; kind: string; tok?: string | null; sym?: string | null; wallet?: string | null;
  usd?: number | null; amt?: number | null; tx?: string | null; x?: Record<string, unknown> | null;
  replay?: boolean;
};
export function sackWeight(s:Sack|null|undefined,a:string){
 const x=s?.legs?.find(l=>l.address?.toLowerCase()===a.toLowerCase())?.weightBps;
 return typeof x==="number"&&Number.isInteger(x)&&x>=0&&x<=10000?(x/100).toFixed(2)+"%":"—";
}
export type Sack = {
  legs?:{address:string;weightBps?:number}[];
  address: string; symbol: string; name: string; supply: string; holders: number;
  value?: { unpriced?:string[]; usd: number|null; hype: string|null; trusted?: boolean; at?:number; stale?: unknown[]; change24hPct?: number | null } | null;
  pool?: { poolId: string; price: string; reserveHype?: string; premiumBps?: number | null } | null;
  rewardsInside?: { address: string; symbol: string; perShare: string; birthPerShare: string; usd: number; decimals: number }[];
  claimMask?: string; createdAt?: number;
};
export type State = {
  builds?:string[];
  at: number; name: string; symbol: string; sack: Sack | null; sackHolders: { address: string; balance: string; pct: number; label?: string | null }[];
  legs: Leg[];
  buyback: { status: string; totals: Record<string, string> | null; treasury: Record<string, string> | null; montraUsd: number | null } | null;
  ambient: { traders1h: number; buys1h: number; sells1h: number; vol24Usd: number; burnsLastHour: number; burnsLastHourUsd: number; rewards24Usd: number; rewards24Count: number; recipeUsd: number };
  counts: { kind: string; c: number }[];
};
export type Board = { wallet: string; usd: number; n: number; last: number };
export type Boards = { since: number; burners: Board[]; buyers: Board[]; dumpers: Board[]; holders: { address: string; balance: string; pct: number }[] };

// ------------------------------------------------------------------ a tiny store
type Store = {
  state: State | null; boards: Boards | null; feed: Ev[]; history:Ev[]; live: boolean; replaying: boolean; online: boolean;
  wallet: string | null; follow: boolean; muted: boolean; volume: number; lowGfx: boolean; ultra: boolean; panel: string | null;
  caption: { who: string; text: string; ev: Ev; at: number } | null; audioOn: boolean;
};
const params = new URLSearchParams(typeof location !== "undefined" ? location.search : "");
let S: Store = {
  state: null, boards: null, feed: [], history:[], live: false, replaying: false, online: true,
  wallet: (typeof localStorage !== "undefined" && localStorage.getItem("np.wallet")) || null,
  follow: true, muted: (typeof localStorage !== "undefined" && localStorage.getItem("np.muted")) === "1",
  volume: Number((typeof localStorage !== "undefined" && localStorage.getItem("np.vol")) ?? 0.8),
  lowGfx: params.get("q") === "low" || (!params.has("q") && typeof localStorage !== "undefined" && localStorage.getItem("np.low") === "1"),
  ultra: params.get("q") === "4k" || (!params.has("q") && typeof localStorage !== "undefined" && localStorage.getItem("np.ultra") === "1"),
  panel: null, caption: null, audioOn: false,
};
const subs = new Set<() => void>();
export function set(p: Partial<Store>) { S = { ...S, ...p }; subs.forEach((f) => f()); }
export function get() { return S; }
export function useStore<T>(sel: (s: Store) => T): T {
  return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => sel(S), () => sel(S));
}

// ------------------------------------------------------------------ the scene queue: the director takes one event at a time
type Listener = (e: Ev) => void;
const listeners = new Set<Listener>();
export function onScene(f: Listener) { listeners.add(f); return () => listeners.delete(f); }
const queue: Ev[] = [];
const joined = Date.now(), seen = new Map<string,number>();
export function pushScene(e: Ev) {
  const now=Date.now();
  if(!fresh(e,now,joined))return;
  if(e.tok && !basket.some(l=>!l.reward && l.a===e.tok?.toLowerCase()))return;
  const scene=sceneEvent(e,basket);
  if(!scene || seen.has(eventKey(scene)))return;
  seen.set(eventKey(scene),now);
  queue.push(scene);
  // Preserve chronology and give buys, mints and burns first choice over
  // background distributions and silent raids when events arrive together.
  const rank=(e:Ev)=>e.kind.includes("sell")?2:e.kind==="reward"?1:0;
  queue.sort((a,b)=>rank(a)-rank(b)||a.t-b.t);
  queue.length=Math.min(queue.length,8);
  if(!scene.kind.includes("sell"))set({feed:[scene,...S.feed].sort((a,b)=>b.t-a.t).slice(0,200)});
}
export function nextScene(): Ev | undefined {
  while(queue.length) {
    const e=queue.shift()!;
    if(fresh(e,Date.now(),joined)) return e;
  }
}
export function playScene(e: Ev) { listeners.forEach((f) => f(e)); }

// ------------------------------------------------------------------ fetchers
async function j<T>(path: string): Promise<T | null> {
  try { const r = await fetch(FEED + path, { cache: "no-store", signal:AbortSignal.timeout(9000) }); if (!r.ok) return null; return (await r.json()) as T; } catch { return null; }
}
let current:Sack|null=null;
export async function readSack(){
  try{
    const resp=await fetch("https://api.montramarkets.xyz/api/composites/"+config.sack,{cache:"no-store",signal:AbortSignal.timeout(9000)});
    if(!resp.ok)throw Error();
    const detail=await resp.json();
    if(detail.address!==config.sack||detail.factory!==config.compositeFactory||detail.symbol!=="SACK")throw Error();
    current=detail;
    if(S.state)set({state:{...S.state,sack:current}});
    return current;
  }catch{current=null;return null}
}
async function pollState() {
  const s = await j<State>("/state");
  if (s) set({ state: {...s,sack:current??(s.sack?.address?.toLowerCase()===config.sack?s.sack:null),legs:basket.map(b=>({...s.legs.find(l=>l.a.toLowerCase()===b.a),...b}))}, online: true }); else set({ online: false });
}
async function pollBoards() { const b = await j<Boards>("/boards"); if (b) set({ boards: b }); }

// Overlap SSE with a short rolling tail. A proxy can keep an idle SSE connection
// open indefinitely. The same transaction must never trigger twice.
let started=false;
export async function boot() {
  if(started)return;
  started=true;
  // A separate shelf for delayed and pre-join receipts. Never pass it to pushScene.
  const history=async()=>{
    const r=await j<{events:Ev[]}>("/replay");
    if(!Array.isArray(r?.events))return;
    const now=Date.now(),rows=new Map<string,Ev>();
    for(const e of r.events){
      if(!Number.isSafeInteger(e.t)||e.t>now+2000||e.t<now-86400000||!/^0x[a-f0-9]{64}$/i.test(e.tx??""))continue;
      const v=sceneEvent(e,basket);
      if(v&&!v.kind.includes("sell"))rows.set(eventKey(v),v);
    }
    set({history:[...rows.values()].sort((a,b)=>b.t-a.t)});
  };
  void history();setInterval(history,60000);
  void pollState(); void pollBoards(); void readSack();
  setInterval(readSack,60000);
  setInterval(pollState,15_000); setInterval(pollBoards,60_000);
  const es=new EventSource(FEED+"/stream");
  es.addEventListener("ev",m=>{
    try { pushScene(JSON.parse((m as MessageEvent).data)); } catch { /* polling recovers */ }
  });
  const poll=async()=>{
    const r=await j<{events:Ev[], tradesAt?:number,logsAt?:number,sackAt?:number}>("/events?after=0");
    const now=Date.now();
    const live=!!r && [r.tradesAt,r.logsAt,r.sackAt].every(t=>t!==undefined&&Math.abs(now-t)<45000);
    if(live!==S.live)set({live});
    for(const e of r?.events??[])pushScene(e);
    for(const [key,t] of seen) if(now-t>90000)seen.delete(key);
    // Keep receipts available to inspect for the current session.
    setTimeout(poll,8000);
  };
  void poll();
}

// ------------------------------------------------------------------ formatting
export const short = (a?: string | null) => (a ? a.slice(0, 6) + "…" + a.slice(-4) : "");
export function usd(n?: number | null, digits = 0) {
  if (n == null || !isFinite(n)) return "–";
  if (Math.abs(n) >= 1e6) return "$" + (n / 1e6).toFixed(2) + "M";
  if (Math.abs(n) >= 1e4) return "$" + (n / 1e3).toFixed(1) + "K";
  if (Math.abs(n) >= 100) return "$" + Math.round(n).toLocaleString("en-US");
  return "$" + n.toFixed(n < 10 ? Math.max(digits, 2) : digits);
}
export function amount(n?: number | null) {
  if (n == null || !isFinite(n)) return "–";
  if(n>0&&n<.01)return Number(n.toPrecision(3)).toString();
  if (n >= 1e9) return (n / 1e9).toFixed(2) + "B";
  if (n >= 1e6) return (n / 1e6).toFixed(2) + "M";
  if (n >= 1e3) return (n / 1e3).toFixed(1) + "K";
  return n.toFixed(n < 10 ? 2 : 0);
}
// Elysium (chain 99901) has no public explorer Montra links to yet: hashes are shown and copied, not linked.
export const copy = (s: string) => navigator.clipboard?.writeText(s).catch(() => {});

// dev only: inject a scene to test gameplay (never in the production build)
if (import.meta.env.DEV && typeof window !== "undefined") Object.assign(window, { __push: pushScene });
