// One place that decides how much the device can take. Phones and the low-graphics switch get fewer flakes,
// smaller lightmaps, no bloom and a capped pixel ratio.
import { get } from "../data";

const coarse = typeof matchMedia !== "undefined" && matchMedia("(pointer: coarse)").matches;
const cores = typeof navigator !== "undefined" ? navigator.hardwareConcurrency || 4 : 4;
const mobile = coarse || (typeof navigator !== "undefined" && /iPhone|iPad|iPod|Android/i.test(navigator.userAgent));

export const reducedMotion = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
export const isTouch = coarse;

export const quality = {
  mobile,
  get low() { return get().lowGfx || (mobile && cores <= 4); },
  dpr: (mobile ? [1, 1.5] : [1, 2]) as [number, number],
  lightmapSize: mobile ? 2048 : 4096,
  aniso: mobile ? 4 : 8,
};
