// After a bake: lightmaps to webp, town.glb and props.glb compressed (meshopt, webp textures), the raw outputs kept aside.
// Run: node scripts/town.mjs
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, renameSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const T = process.argv[2] || join(ROOT, "public", "game", "town");
const RAW = process.argv[2] ? join(T, "raw") : join(ROOT, "blender", "raw_town");
mkdirSync(RAW, { recursive: true });
const run = (cmd, args) => execFileSync(cmd, process.platform === "win32" ? args.map((a) => (/[\s]/.test(a) ? `"${a}"` : a)) : args, { stdio: "inherit", shell: process.platform === "win32" });
const kb = (f) => Math.round(statSync(f).size / 1024) + " KB";

for (const n of ["core_day", "core_night", "ground_day", "ground_night"]) {
  const png = join(T, `lm_${n}.png`);
  if (!existsSync(png)) continue;
  run("ffmpeg", ["-loglevel", "error", "-y", "-i", png, "-c:v", "libwebp", "-quality", "88", "-compression_level", "6", join(T, `lm_${n}.webp`)]);
  renameSync(png, join(RAW, `lm_${n}.png`));
  console.log(n, kb(join(T, `lm_${n}.webp`)));
}
for (const g of ["town", "props"]) {
  const src = join(T, `${g}.glb`);
  if (!existsSync(src)) continue;
  const raw = join(RAW, `${g}.glb`);
  renameSync(src, raw);
  const tmp = join(RAW, `${g}.tmp.glb`);
  // no prune/optimize: they drop attributes the materials don't reference (uv1 and COLOR_1 carry the bake)
  run("npx", ["--yes", "@gltf-transform/cli", "dedup", raw, tmp]);
  run("npx", ["--yes", "@gltf-transform/cli", "webp", tmp, tmp, "--quality", "86"]);
  run("npx", ["--yes", "@gltf-transform/cli", "resize", tmp, tmp, "--width", "1024", "--height", "1024"]);
  run("npx", ["--yes", "@gltf-transform/cli", "meshopt", tmp, src, "--level", "medium"]);
  console.log(g, kb(raw), "->", kb(src));
}
