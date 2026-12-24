// Use the recorded lines and six token calls. Wallet text never enters the mix.
import type { Ev } from "../data";
import { audioCtx, audioReady, load, manifest, playFile } from "./audio";
import { BUY_MIN_USD } from "./sceneRules";

const pick = <T,>(a?: T[]) => a?.length ? a[Math.floor(Math.random()*a.length)] : undefined;
const names=new Set(["MONTRA","BLOB","Troy","LEASH","IMG","CHAMELEON"]);
let free=0;
let scheduling=Promise.resolve();

function speak(pieces: (string | undefined)[], symbol?:string) {
  const ctx=audioCtx(), m=manifest();
  if(!ctx || !m) return;
  const files=pieces.filter((p):p is string=>!!p);
  const call=symbol && names.has(symbol) ? m.words[symbol] : undefined;
  const decoded=Promise.all([...files,...(call?[call]:[])].map(load));
  scheduling=scheduling.then(async()=>{
    await decoded;
    if(free>ctx.currentTime+1.4||document.hidden) return;
    let t=Math.max(ctx.currentTime+.08,free);
    for(const f of files) t=await playFile(f,"voice",t) || t;
    if(call && symbol){
      t=await playFile(call,"voice",t+.045,.96,1) || t;
      void playFile(m.sfx.bell?.[0],"sfx",t+.08,.14,1.17);
    }
    free=t+.16;
  }).catch(console.warn);
  return scheduling;
}

export async function say(e: Ev) {
  if(!audioCtx() || ["sell","pool_sell"].includes(e.kind)) return;
  await audioReady;
  const m=manifest();
  if(!m) return;
  const u=e.usd??0;
  if(e.kind==="buy"){
    if(!Number.isFinite(u) || u<BUY_MIN_USD) return;
    const tier=u>=2500?3:u>=250?2:1;
    const lead=pick(m.lines["buy."+tier]);
    // Use short calls with a laugh for small trades and the whale take for large ones.
    return speak([tier===1?pick(m.lines.laugh):undefined,lead],e.sym??undefined);
  }
  const line=pick(m.lines[e.kind]);
  if(e.kind==="pool_buy")return speak([pick(m.lines.laugh)]);
  if(!line) return;
  return speak([line],e.kind==="buyback"?"MONTRA":e.kind==="burn"?e.sym??undefined:undefined);
}

export async function greet() {
  await audioReady;
  return speak([pick(manifest()?.lines.welcome)]);
}
