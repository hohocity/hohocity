// Everything the town needs before it opens. vite.config.ts measures these files, so the loading screen knows the
// real size of the job. No imports here: the build reads this file too.
const cast=["santa","tailor","man2","man","woman","elf","elf2","guide","kid","warden"];
const kit=["wooden_lantern_01","wine_barrel_01","wooden_bucket_01","wooden_crate_01"];
const tiles=["snow_nor_gl","snow_diff","cobble_diff","cobble_nor_gl","brick_diff","brick_nor_gl","planks_diff","roof_slates_02","old_sandstone_02"];
export const MODELS=["/game/town/props.glb","/game/anims.glb","/game/velvet-sack.glb",...cast.map(n=>`/game/chars/${n}.glb`),...kit.map(n=>`/game/${n}.glb`),"/game/chars/reindeer.glb?v=caribou2"];
export const TOWN="/game/town/town.glb";
export const HDRI="/ph/hdri/blaubeuren_church_square_1k.hdr";
export const TEXTURES=[...["core_day","core_night","ground_day","ground_night"].map(n=>`/game/town/lm_${n}.webp`),"/game/town/bays.webp",...tiles.map(n=>`/ph/tex/${n}.webp`)];
export const bootFiles=()=>[TOWN,HDRI,...MODELS.map(p=>p.split("?")[0]),...TEXTURES];
