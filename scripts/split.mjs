// Split one ElevenLabs take into lines at its pauses: node scripts/split.mjs <in.mp3> <outPrefix> <expected> [minSilence] [noiseDb]
// Prints the cut list; writes <outPrefix>_NN.mp3 (trimmed, short fades) into public/audio.
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
const [inp, prefix, expected, minS = "0.55", noise = "-38"] = process.argv.slice(2);
const r = spawnSync("ffmpeg", ["-hide_banner", "-i", inp, "-af", `silencedetect=noise=${noise}dB:d=${minS}`, "-f", "null", "-"], { encoding: "utf8" });
const log = r.stderr;
const dur = Number(/Duration: (\d+):(\d+):([\d.]+)/.exec(log).slice(1).reduce((a, x, i) => a + Number(x) * [3600, 60, 1][i], 0));
const starts = [...log.matchAll(/silence_start: ([\d.]+)/g)].map((m) => +m[1]);
const ends = [...log.matchAll(/silence_end: ([\d.]+)/g)].map((m) => +m[1]);
const segs = [];
let cur = 0;
for (let i = 0; i < starts.length; i++) { if (starts[i] - cur > 0.25) segs.push([cur, starts[i]]); cur = ends[i] ?? dur; }
if (dur - cur > 0.25) segs.push([cur, dur]);
// --merge=13,20: join segment N (1-based) with the next one (a line the take paused inside)
const mg = (process.argv.find((a) => a.startsWith("--merge=")) ?? "").slice(8).split(",").filter(Boolean).map(Number).sort((a, b) => b - a);
for (const n of mg) { const a = segs[n - 1], b = segs[n]; if (a && b) segs.splice(n - 1, 2, [a[0], b[1]]); }
console.log(`${segs.length} segments (expected ${expected})`, segs.map(([a, b]) => `${a.toFixed(2)}-${b.toFixed(2)}`).join(" "));
if (process.argv.includes("--write") || String(segs.length) === expected) {
  fs.mkdirSync("public/audio", { recursive: true });
  segs.forEach(([a, b], i) => {
    const s = Math.max(0, a - 0.06), d = b - a + 0.16;
    execFileSync("ffmpeg", ["-v", "error", "-y", "-ss", String(s), "-t", String(d), "-i", inp, "-af", `afade=t=in:d=0.02,afade=t=out:st=${(d - 0.06).toFixed(3)}:d=0.06,loudnorm=I=-16:TP=-1.5`, "-ar", "44100", "-b:a", "96k", `public/audio/${prefix}_${String(i + 1).padStart(2, "0")}.mp3`]);
  });
  console.log("wrote", segs.length);
}
