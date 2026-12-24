// The director: in Watch mode the camera is a cinematographer. Every chain event cues a shot (where to look, how far,
// a title card); between events it tours the town's set pieces, each with a card saying what drives it.
import * as THREE from "three";
import { useSyncExternalStore } from "react";

export type Card = { kicker: string; title: string; text?: string; tone?: "gold" | "berry" | "pine" };
export type Shot = { finale?:boolean; target: THREE.Vector3; dist: number; height: number; orbit: number; until: number; card?: Card; follow?:number; yaw?: number };

export const director = {
  on: typeof location !== "undefined" && new URLSearchParams(location.search).has("watch"),
  shot: null as Shot | null,
  since: 0,
  tourUntil:0,
  following:false,
};

let card: (Card & { at: number }) | null = null;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
export function useCard() { return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => card, () => card); }
export function useDirectorOn() { return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => director.on, () => director.on); }
export function setDirector(on: boolean) { director.on = on; director.following=false; director.tourUntil=0; director.shot = null; card = null; emit(); }

/** cue a shot on a chain event (or a tour stop). Ignored in Play mode except for its card. */
export function cue(target: THREE.Vector3 | [number, number, number], o: { finale?:boolean; dist?: number; height?: number; orbit?: number; dur?: number; card?: Card; follow?:number; yaw?: number } = {}) {
  const t = Array.isArray(target) ? new THREE.Vector3(...target) : target.clone();
  director.following=false;
  director.shot = { finale:o.finale, target: t, dist: o.dist ?? 14, height: o.height ?? 5, orbit: o.orbit ?? 0.06, until: performance.now() + (o.dur ?? 7000), card: o.card, follow:o.follow, yaw: o.yaw };
  director.since = performance.now();
  if (!o.card && card) clearCard();
  if (o.card && director.on) { card = { ...o.card, at: Date.now() }; emit(); setTimeout(() => { if (card && Date.now() - card.at >= (o.dur ?? 7000) - 50) { card = null; emit(); } }, o.dur ?? 7000); }
}
export function clearCard() { card = null; emit(); }
