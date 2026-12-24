// Download CC0 assets from Poly Haven (polyhaven.com, CC0) into public/ph: PBR textures, the HDRI and a few props.
// node scripts/polyhaven.mjs
import fs from "node:fs"; import path from "node:path";
import { fileURLToPath } from "node:url";
const OUT = fileURLToPath(new URL("../public/ph/", import.meta.url));
const TEX = { snow: "snow_02", cobble: "cobblestone_floor_04", brick: "red_brick", plaster: "white_plaster_02", planks: "weathered_planks", roof: "roof_slates_02", stone: "rustic_stone_wall_02", bark: "bark_brown_02", rock: "rock_face_03", wood: "fine_grained_wood", leather: "leather_red_02", metal: "metal_plate" };
const MAPS = ["diff", "nor_gl", "arm"];
const HDRI = ["blaubeuren_church_square", "birchwood"];
const MODELS = ["pine_tree_01", "fir_tree_01", "fir_sapling_medium", "street_lamp_01", "wooden_barrels_01", "wooden_crate_01", "painted_wooden_bench", "wooden_lantern_01", "stone_fire_pit", "barrel_stove", "tree_stump_01", "boulder_01", "wooden_bucket_01", "wine_barrel_01", "wooden_ladder"];
async function get(url, file) {
  if (fs.existsSync(file) && fs.statSync(file).size > 0) return;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const r = await fetch(url); if (!r.ok) throw new Error(r.status + " " + url);
  fs.writeFileSync(file, Buffer.from(await r.arrayBuffer()));
}
const files = async (id) => (await fetch("https://api.polyhaven.com/files/" + id)).json();
for (const [k, id] of Object.entries(TEX)) {
  const f = await files(id);
  for (const m of MAPS) { const e = f[m === "arm" ? "arm" : m === "nor_gl" ? "nor_gl" : "Diffuse"]?.["2k"]?.jpg ?? f[m]?.["2k"]?.jpg; if (e) await get(e.url, `${OUT}tex/${k}_${m}.jpg`); else console.log("missing", id, m, Object.keys(f).join(",")); }
  console.log("tex", k, id);
}
for (const id of HDRI) { const f = await files(id); await get(f.hdri["2k"].hdr.url, `${OUT}hdri/${id}_2k.hdr`); await get(f.hdri["1k"].hdr.url, `${OUT}hdri/${id}_1k.hdr`); console.log("hdri", id); }
for (const id of MODELS) {
  const f = await files(id); const g = f.gltf?.["1k"]?.gltf; if (!g) { console.log("no gltf", id); continue; }
  await get(g.url, `${OUT}models/${id}/${id}.gltf`);
  for (const [rel, inc] of Object.entries(g.include ?? {})) await get(inc.url, `${OUT}models/${id}/${rel}`);
  console.log("model", id);
}
fs.writeFileSync(OUT + "CREDITS.txt", "All assets in this folder are CC0 from Poly Haven (https://polyhaven.com).\n" + JSON.stringify({ TEX, HDRI, MODELS }, null, 1));
