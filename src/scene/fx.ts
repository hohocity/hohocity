// Shared, mutable scene state the director writes and the scene pieces read every frame (no React re-renders).
import { get } from "../data";

export const fx = {
  /** furnace: resting glow from the burns of the last hour, plus a roar the director adds on a burn */
  fireNow: 2,
  roar: 0,
  roarUntil: 0,
  fireTarget() {
    const st = get().state;
    const base = 2.2 + Math.min(4, (st?.ambient.burnsLastHour ?? 0) * 0.6);
    const roar = performance.now() < fx.roarUntil ? fx.roar : 0;
    return base + roar;
  },
  caveNow: 1.2,
  caveTarget: 1.2,
  /** scale tilt in radians: pool price over value, from the SACK pool's premium (the elf levels it on an arb) */
  scaleTilt: 0,
  bellSwing: 0,
  /** presents under the tree (harvested rewards) and a burst queue for falls */
  presents: 0,
  coinRain: [] as { at: number; pos: [number, number, number] }[],
  sparks: [] as { at: number; pos: [number, number, number]; n: number; color: number }[],
  fireworks: [] as { at: number; pos: [number, number, number]; color: number }[],
  /** the camera's point of interest while following the action */
  focus: null as null | { p: [number, number, number]; dist: number; until: number; height: number },
};
