// Game audio: SFX and stings from /audio/manifest.json (recorded on ElevenLabs), spatial one-shots, music bed.
// Until a sound is recorded it is simply silent (never a beep stand-in).
type Manifest = { sfx: Record<string, string[]>; lines: Record<string, string[]>; chars: Record<string, string>; words: Record<string, string>; stings: Record<string, string[]>; bgm?: string; ambience?: string };
let M: Manifest | null = null;
let ctx: AudioContext | null = null;
let master: GainNode, sfxBus: GainNode, voiceBus: GainNode, musicBus: GainNode;
const buf = new Map<string, Promise<AudioBuffer | null>>();
export const audioReady = fetch("/audio/manifest.json").then((r) => (r.ok ? r.json() : null)).then((m) => { M = m; }).catch(() => {});

let playing = false;
/** Open the audio device and decode the music while the loading screen is up. It stays silent until startAudio. */
export function prepareAudio() {
  if (ctx || !window.AudioContext) return;
  ctx = new AudioContext();
  master = ctx.createGain(); master.connect(ctx.destination);
  sfxBus = ctx.createGain(); sfxBus.gain.value = 0.8; sfxBus.connect(master);
  voiceBus = ctx.createGain(); voiceBus.gain.value = 1.2; voiceBus.connect(master);
  musicBus = ctx.createGain(); musicBus.gain.value = 0.22; musicBus.connect(master);
  void audioReady.then(() => { for (const f of [M?.bgm, M?.ambience]) if (f) void load(f); });
}
export function startAudio(vol: number, muted: boolean) {
  prepareAudio();
  if (!ctx) return;
  if (ctx.state !== "running") void ctx.resume();
  if (playing) return;
  playing = true;
  setVolume(vol, muted);
  audioReady.then(() => { loop(M?.bgm, musicBus); loop(M?.ambience, sfxBus, 0.38); });
}
export function setVolume(v: number, muted: boolean) { if (ctx) master.gain.setTargetAtTime(muted ? 0 : v, ctx.currentTime, 0.05); }
export const audioCtx = () => ctx;
export const masterNode = () => master;
export function load(f: string) {
  if (!ctx) return Promise.resolve(null);
  if (!buf.has(f)) buf.set(f, fetch("/audio/" + f).then((r) => r.arrayBuffer()).then((b) => ctx!.decodeAudioData(b)).catch(() => { buf.delete(f); return null; }));
  return buf.get(f)!;
}
async function loop(f: string | undefined, bus: GainNode, gain = 1) {
  if (!f || !ctx) return;
  const b = await load(f); if (!b || !ctx) return;
  const s = ctx.createBufferSource(); s.buffer = b; s.loop = true;
  const g = ctx.createGain(); g.gain.value = gain; s.connect(g).connect(bus); s.start();
}
const pick = <T,>(a?: T[]) => (a && a.length ? a[Math.floor(Math.random() * a.length)] : undefined);
export async function playFile(f: string | undefined, bus: "sfx" | "voice" = "sfx", at = 0, gain = 1, rate = 1, pan = 0) {
  if (!f || !ctx) return 0;
  const b = await load(f); if (!b || !ctx) return 0;
  const s = ctx.createBufferSource(); s.buffer = b;
  const g = ctx.createGain(); g.gain.value = gain;
  s.playbackRate.value = rate;
  const output = bus === "voice" ? voiceBus : sfxBus;
  s.connect(g);
  if (pan && ctx.createStereoPanner) {
    const p = ctx.createStereoPanner();
    p.pan.value = pan;
    g.connect(p).connect(output);
  } else g.connect(output);
  const t = Math.max(ctx.currentTime, at); s.start(t);
  return t + b.duration / rate;
}
/** a one-shot SFX by key, quieter with distance (metres) */
export function sfx(key: string, dist = 0) { if (!M) return; playFile(pick(M.sfx[key]), /_voice$|^krampus_|gift_incoming/.test(key) ? "voice" : "sfx", 0, Math.max(0.08, 1 - dist / 80)); }
export function sting(key: string) { if (!M) return; playFile(pick(M.stings[key] ?? M.stings.any), "sfx", 0, 0.9); }
export const manifest = () => M;

// Short filtered impacts. Soft powder has a longer noise tail than stone.
const steps: AudioBuffer[]=[];
export function footstep(snow:boolean,side:number) {
  if(!ctx || ctx.state!=="running")return;
  const index=snow?1:0;
  if(!steps[index]){
    const sample=ctx.createBuffer(1,Math.ceil(ctx.sampleRate*.235),ctx.sampleRate);
    const data=sample.getChannelData(0);
    let low=0;
    for(let i=0;i<data.length;i++){
      const t=i/ctx.sampleRate;
      low+=(Math.random()*2-1-low)*(snow?.34:.18);
      const crunch=snow?(.5+.38*Math.sin(130*t)+.12*Math.sin(247*t)):1;
      data[i]=(.28*Math.sin(460*t)*Math.exp(-39*t)+low*crunch*Math.exp(-(snow?15:38)*t))*Math.min(1,t*640);
    }
    steps[index]=sample;
  }
  const src=ctx.createBufferSource(), gain=ctx.createGain(), pan=ctx.createStereoPanner();
  src.buffer=steps[index];
  src.playbackRate.value=.9+Math.random()*.21;
  gain.gain.value=snow?.38:.26;
  pan.pan.value=side*.16;
  src.connect(gain).connect(pan).connect(sfxBus);
  src.start();
}

// A low pressure wave followed by a longer shower of delayed crackles.
let shell: AudioBuffer | undefined;
export function fireworkReport(index:number){
  if(!ctx||ctx.state!=="running")return;
  if(!shell){
    shell=ctx.createBuffer(1,Math.ceil(ctx.sampleRate*1.8),ctx.sampleRate);
    const data=shell.getChannelData(0);
    let bass=0,crackle=0;
    for(let i=0;i<data.length;i++){
      const t=i/ctx.sampleRate, noise=Math.random()*2-1;
      bass+=(noise-bass)*.046;
      if(t>.2&&Math.random()<.0017)crackle=.18*Math.random();
      data[i]=Math.min(1,t*200)*(.48*Math.sin(390*t+7*Math.sin(21*t))*Math.exp(-8*t)+bass*2.4*Math.exp(-4*t)+noise*crackle*Math.exp(-1.4*t));
      crackle*=.986;
    }
  }
  const src=ctx.createBufferSource(), gain=ctx.createGain(), pan=ctx.createStereoPanner();
  src.buffer=shell;src.playbackRate.value=.87+(index%3)*.117;
  gain.gain.value=.56;pan.pan.value=Math.sin(index*2.3)*.56;
  src.connect(gain).connect(pan).connect(sfxBus);
  src.start(ctx.currentTime+.115);
}

// Axle pairs crossing a rail joint. Distance along the line sets the cadence.
let jointSample:AudioBuffer|undefined;
export function railJoint(){
  if(!ctx||ctx.state!=="running")return;
  if(!jointSample){
    jointSample=ctx.createBuffer(1,Math.ceil(ctx.sampleRate*.29),ctx.sampleRate);
    const data=jointSample.getChannelData(0);
    let rumble=0;
    for(let i=0;i<data.length;i++){
      const t=i/ctx.sampleRate;
      rumble+=.062*(Math.random()*2-1-rumble);
      data[i]=Math.min(1,680*t)*(.68*Math.sin(499*t)*Math.exp(-39*t)+.14*Math.sin(2825*t)*Math.exp(-24*t)+rumble*Math.exp(-13*t));
    }
  }
  for(const delay of [0,.092]){
    const hit=ctx.createBufferSource(),gain=ctx.createGain();
    hit.buffer=jointSample;hit.playbackRate.value=.93+.12*Math.random();
    gain.gain.value=delay?.09:.15;hit.connect(gain).connect(sfxBus);hit.start(ctx.currentTime+delay);
  }
}
