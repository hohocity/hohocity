import type { Ev, Leg } from "../data";

export const BUY_MIN_USD = 10;
export const MAX_AGE = 45_000;
export function fresh(e:Ev, now:number, joined=0) {
  return !e.replay && Number.isSafeInteger(e.t) && e.t>=joined && e.t>=now-MAX_AGE && e.t<=now+2000
    && typeof e.tx==="string" && /^0x[a-f0-9]{64}$/i.test(e.tx);
}
export function eventKey(e:Ev) {
  return [e.tx?.toLowerCase(), e.kind, e.tok?.toLowerCase()].join("/");
}
const village = new Set(["harvest", "redeem", "mint", "arb", "create", "holder"]);


// Only eligible basket trades get a public announcement. Pool trades in
// SACK are separate from the six legs. A large sale can spawn a silent raid.
export function sceneEvent(e: Ev, legs: Pick<Leg, "s" | "a" | "reward">[]): Ev | null {
  if(e.kind==="redeem" && e.x?.raw==="sell")return null;
  const value = Number.isFinite(e.usd) ? e.usd! : 0;
  if (e.kind === "buy" || e.kind === "sell") {
    if (value < (e.kind === "buy" ? BUY_MIN_USD : 250)) return null;
    const leg = legs.find(l => !l.reward && l.a.toLowerCase() === e.tok?.toLowerCase());
    return leg ? { ...e, sym: leg.s } : null;
  }
  if(e.kind==="burn"||e.kind==="buyback"||e.kind==="reward"){
    const l=legs.find(l=>!l.reward&&l.a===e.tok?.toLowerCase());
    if(!l||e.kind==="buyback"&&l.s!=="MONTRA"||!Number.isFinite(e.amt)||!(Number(e.amt)>0))return null;
    return e.kind==="reward"&&value<1?null:{...e,sym:l.s};
  }
  // The aggregate SACK harvest supersedes individual claim logs.
  if(e.kind==="pool_buy"&&Number(e.amt)>0)return {...e,sym:"SACK"};
  if(e.kind==="pool_sell"&&value>=250)return e;
  if(village.has(e.kind))return {...e,sym:"SACK"};
  return null;
}
