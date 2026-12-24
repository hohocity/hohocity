// Audio: Santa / elf / Krampus lines, spoken wallet addresses and amounts stitched from recorded pieces, SFX and BGM.
// Everything is listed in /audio/manifest.json; a piece that is not recorded yet is simply skipped (never faked).
//   manifest = { lines: { "<kind>.<tier>": ["file.mp3", …] }, chars: { "0": "c0.mp3", …, "zx": "zero-x.mp3" },
//                words: { "thousand": "…", "million": "…", "dollars": "…", "<SYM>": "…" }, sfx: { "<kind>": ["…"] }, bgm: "…", stings: { … } }
import { get, set, type Ev } from "../data";
import { tierOf } from "../scene/Director";

type Manifest = { lines: Record<string, string[]>; chars: Record<string, string>; words: Record<string, string>; sfx: Record<string, string[]>; stings: Record<string, string[]>; bgm?: string };
let M: Manifest | null = null;
let ctx: AudioContext | null = null;
let master: GainNode, voiceBus: GainNode, sfxBus: GainNode, musicBus: GainNode;
const buffers = new Map<string, Promise<AudioBuffer | null>>();
let voiceFree = 0; // when the voice channel is free (ctx time)
let bgmSrc: AudioBufferSourceNode | null = null;

fetch("/audio/manifest.json").then((r) => (r.ok ? r.json() : null)).then((m) => { M = m; }).catch(() => {});

function load(f: string) {
  if (!ctx) return Promise.resolve(null);
  if (!buffers.has(f)) buffers.set(f, fetch("/audio/" + f).then((r) => r.arrayBuffer()).then((b) => ctx!.decodeAudioData(b)).catch(() => null));
  return buffers.get(f)!;
}
const pick = <T,>(a?: T[]) => (a && a.length ? a[Math.floor(Math.random() * a.length)] : undefined);

/** call from the first click (browsers start audio only after a gesture) */
export function startAudio() {
  if (ctx) return;
  ctx = new AudioContext();
  master = ctx.createGain(); master.connect(ctx.destination);
  voiceBus = ctx.createGain(); voiceBus.connect(master);
  sfxBus = ctx.createGain(); sfxBus.gain.value = 0.7; sfxBus.connect(master);
  musicBus = ctx.createGain(); musicBus.gain.value = 0.28; musicBus.connect(master);
  applyVolume();
  set({ audioOn: true });
  startBgm();
}
export function applyVolume() {
  if (!ctx) return;
  const s = get();
  master.gain.setTargetAtTime(s.muted ? 0 : s.volume, ctx.currentTime, 0.05);
}
async function startBgm() {
  if (!ctx || !M?.bgm || bgmSrc) return;
  const b = await load(M.bgm);
  if (!b || !ctx) return;
  bgmSrc = ctx.createBufferSource(); bgmSrc.buffer = b; bgmSrc.loop = true; bgmSrc.connect(musicBus); bgmSrc.start();
}

async function play(f: string | undefined, bus: GainNode, at?: number) {
  if (!f || !ctx) return 0;
  const b = await load(f);
  if (!b || !ctx) return 0;
  const s = ctx.createBufferSource(); s.buffer = b; s.connect(bus);
  const t = Math.max(ctx.currentTime, at ?? 0);
  s.start(t);
  return t + b.duration;
}

/** "zero x five a nine six": the first 4 characters after 0x, spoken from recorded pieces */
function addressPieces(w: string) {
  if (!M) return [];
  const out = [M.chars.zx];
  for (const ch of w.slice(2, 6).toLowerCase()) out.push(M.chars[ch]);
  return out.filter(Boolean) as string[];
}
/** "two point four thousand dollars" style: one or two significant digits and a unit */
function amountPieces(u: number) {
  if (!M) return [];
  const unit = u >= 1e6 ? "million" : u >= 1e3 ? "thousand" : "";
  const v = u >= 1e6 ? u / 1e6 : u >= 1e3 ? u / 1e3 : u;
  const s = v >= 10 ? String(Math.round(v)) : v.toFixed(1).replace(/\.0$/, "");
  const out: (string | undefined)[] = [];
  for (const ch of s) out.push(ch === "." ? M.words.point : M.chars[ch]);
  if (unit) out.push(M.words[unit]);
  out.push(M.words.dollars);
  return out.filter(Boolean) as string[];
}

/** voice + SFX for one scene; voice lines queue (never talk over each other), SFX play at once */
export async function say(e: Ev) {
  if (!ctx || !M) return;
  const tier = tierOf(e.usd);
  play(pick(M.sfx[e.kind]), sfxBus);
  if (tier === 3 || (e.kind === "sell" && tier >= 2)) play(pick(M.stings[e.kind] ?? M.stings.any), sfxBus, ctx.currentTime + 0.4);
  if (e.replay && Math.random() < 0.6) return; // replays speak less
  const head = pick(M.lines[`${e.kind}.${tier}`] ?? M.lines[e.kind]);
  if (!head) return;
  let t = Math.max(ctx.currentTime + 0.25, voiceFree);
  if (t - ctx.currentTime > 6) return; // too far behind: drop the line, keep up with the chain
  t = await play(head, voiceBus, t);
  // a wallet and an amount after the line, for the scenes that name them
  if (e.wallet && ["burn", "buy", "sell", "mint", "redeem", "holder"].includes(e.kind)) for (const p of addressPieces(e.wallet)) t = (await play(p, voiceBus, t)) || t;
  if ((e.usd ?? 0) >= 1 && ["burn", "buyback", "buy", "sell", "reward"].includes(e.kind)) for (const p of amountPieces(e.usd!)) t = (await play(p, voiceBus, t)) || t;
  if (e.sym && M.words[e.sym]) t = (await play(M.words[e.sym], voiceBus, t)) || t;
  voiceFree = t + 0.2;
}

let dest: MediaStreamAudioDestinationNode | null = null;
/** the mix as a stream, for clip recording */
export function audioStream() {
  if (!ctx) return null;
  if (!dest) { dest = ctx.createMediaStreamDestination(); master.connect(dest); }
  return dest.stream;
}
