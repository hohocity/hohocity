// Which texture set a device gets. Phones and tablets share one memory budget between the page, the GPU and the
// decoder, and iOS closes a tab that goes past it. They get public/game/lite: the same models and light, with images
// at the size a phone screen can show (scripts/phone-assets.mjs).
export const touch=typeof matchMedia!=="undefined"&&matchMedia("(pointer: coarse)").matches;
const memory=(globalThis.navigator as (Navigator&{deviceMemory?:number})|undefined)?.deviceMemory??8;
export const lean=touch||memory<=4;

const LITE=/^\/game\/(chars\/(?!reindeer)[\w-]+\.glb|velvet-sack\.glb|town\/(town\.glb|bays\.webp|lm_\w+\.webp))/;
const TILES=/^\/ph\/tex\/(snow_nor_gl|snow_diff|cobble_diff|cobble_nor_gl|brick_diff|brick_nor_gl|planks_diff|roof_slates_02|old_sandstone_02)\.webp/;
export function asset(path:string){
  if(!lean)return path;
  if(LITE.test(path))return path.replace("/game/","/game/lite/");
  if(TILES.test(path))return path.replace("/ph/tex/","/ph/lite/");
  return path;
}
