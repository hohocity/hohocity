import {asset,lean} from "./device";
import {bootFiles} from "./bootList";

// The loading screen's numbers. Nothing here is a timer dressed up as progress: the counter is work done over work
// to do on this device. Downloads count real bytes at the speed the connection is giving right now. Building the town
// is counted step by step, priced by how fast this device is, and by its own last visit when there was one.
declare const __BOOT_ALL__:Record<string,[raw:number,wire:number]>;
const sizes=__BOOT_ALL__;
export type Part="models"|"build"|"shaders"|"frames";
const PARTS:Part[]=["models","build","shaders","frames"];
type File={raw:number;wire:number;got:number};
const files=new Map<string,File>();
for(const path of bootFiles().map(asset))if(sizes[path])files.set(path,{raw:sizes[path][0],wire:sizes[path][1],got:0});
// The game's own code. It arrives through import(), which reports only when it is done.
const code:File={raw:1,wire:1.5e6,got:0};files.set("code",code);
const total=[...files.values()].reduce((s,f)=>s+f.wire,0);
const KEY="np.boot."+(lean?"lite":"full");

/** how much slower this device is than the computer the default prices were measured on */
function pace(){
  const t=performance.now();let x=.5;
  for(let i=0;i<1_200_000;i++)x=Math.sin(x)+i*1e-9;
  return x>9?1:Math.min(16,Math.max(.6,(performance.now()-t)/14));
}
let learned=false;
function prices():Record<Part,number>{
  try{
    const saved=JSON.parse(localStorage.getItem(KEY)??"");
    if(PARTS.every(p=>saved[p]>0&&saved[p]<120000)){learned=true;return saved}
  }catch{}
  const k=pace();
  if(import.meta.env.MODE==="measure")performance.mark("pace "+k.toFixed(2));
  return {models:90*k,build:440*k,shaders:760*k,frames:480*k};
}
const price=prices();
const part:Record<Part,{done:number;from:number;to:number;next:number}>=Object.fromEntries(PARTS.map(p=>[p,{done:0,from:0,to:0,next:0}])) as never;
let current:Part|null=null,finished=false,shown=0,rate=0;
const history:{t:number;b:number}[]=[];
const listeners=new Set<()=>void>();
const bytes=()=>{let b=0;for(const f of files.values())b+=f.wire*Math.min(1,f.got/f.raw);return b};

export const boot={
  loaded(path:string){const f=files.get(path.split("?")[0]);if(f)f.got=f.raw},
  /** report a step. `next` is where this part will stand after the step now starting. */
  step(p:Part,done:number,next=done){
    if(finished)return;
    const s=part[p],now=performance.now();
    // `vite build --mode measure` leaves a trail for setting COST in Game.tsx and the prices above.
    if(import.meta.env.MODE==="measure")performance.mark(p+" "+done.toFixed(3));
    // Unpacking overlaps the download. Its own price starts when the last byte is in (see read).
    if(!s.from&&p!=="models")s.from=now;
    s.done=Math.max(s.done,done);s.next=Math.max(s.done,next);
    if(done>=1&&!s.to){
      s.to=now;
      // The build is the first long job on the device itself. How it went reprices what is left.
      if(p==="build"){
        const k=Math.min(3.5,Math.max(.4,(s.to-s.from)/price.build)),w=learned?.6:.9;
        price.shaders*=1+(k-1)*w;price.frames*=1+(k-1)*w;
      }
    }
    current=p;
    // Building only starts once every file is here.
    if(p!=="models"){part.models.from||=now;part.models.to||=now;for(const f of files.values())f.got=f.raw}
  },
  finish(){
    if(finished)return;
    finished=true;
    try{
      const spent={} as Record<Part,number>;
      for(const p of PARTS)spent[p]=Math.max(30,Math.round((part[p].to||performance.now())-(part[p].from||part[p].to||performance.now())));
      localStorage.setItem(KEY,JSON.stringify(spent));
    }catch{}
    if(window.fetch===metered)window.fetch=native;
    listeners.forEach(f=>f());
  },
  get done(){return finished},
  subscribe(f:()=>void){listeners.add(f);return ()=>{listeners.delete(f)}},
  /** where things stand now: 0..1, seconds left, megabytes and what is happening */
  read(){
    const now=performance.now(),got=bytes();
    history.push({t:now,b:got});
    while(history.length>2&&now-history[0].t>2600)history.shift();
    const first=history[0],span=now-first.t;
    const waiting=got<total*.999;
    // The game code shares the line but reports only at its end. A speed read before that would be far too low.
    const known=code.got>0||got>total*.1;
    if(waiting&&known&&span>350){const r=(got-first.b)/span;rate=rate?rate+(r-rate)*.08:r}
    if(!waiting&&!part.models.from&&!part.models.to)part.models.from=now;
    // Bytes per ms. Before the first reading assume a middling mobile connection.
    const download=waiting?(total-got)/(rate>0?Math.max(rate,20):1800):0;
    let left=0;
    for(const p of PARTS){
      const s=part[p];
      if(s.to)continue;
      let cost=price[p],f=s.done;
      if(s.from){
        const spent=now-s.from;
        // Inside a step, move with the clock but never past what that step is worth.
        f=Math.min(s.next,f+(s.next-f)*(1-Math.exp(-1.6*spent/Math.max(80,cost))));
        // What this part has cost so far says more than the forecast, and more so the further it gets.
        if(f>.08)cost+=(spent/f-cost)*Math.min(1,f*1.6);
        else cost=Math.max(cost,spent*1.5);
      }
      left+=cost*(1-f);
    }
    // One clock for both readings: the share of the wait that is over, and the rest of it.
    const rest=download+left,value=finished?1:Math.min(.99,now/(now+rest));
    shown=Math.max(shown,value);
    const stalled=waiting&&span>2500&&got-first.b<2000;
    return {value:shown,seconds:known?rest/1000:null,got:got/1048576,total:total/1048576,
      phase:finished?"done":waiting?(stalled||navigator.onLine===false?"stalled":"download"):current??"models"} as const;
  }
};

// Count bytes as they arrive, inside the same requests the game makes anyway.
const native=window.fetch.bind(window);
const metered:typeof fetch=async(input,init)=>{
  const response=await native(input as RequestInfo,init);
  try{
    const url=new URL(input instanceof Request?input.url:String(input),location.href),file=url.origin===location.origin?files.get(url.pathname):undefined;
    if(!file||!response.ok||!response.body)return response;
    file.got=0;
    const reader=response.body.getReader();
    return new Response(new ReadableStream({
      async pull(c){
        const {done,value}=await reader.read();
        if(done){file.got=file.raw;c.close();return}
        file.got+=value.byteLength;c.enqueue(value);
      },
      cancel(reason){return reader.cancel(reason)}
    }),{status:response.status,statusText:response.statusText,headers:response.headers});
  }catch{return response}
};
if(import.meta.env.MODE==="measure")Object.assign(window,{__files:files});
/** begin counting. Only the page that opens the town calls this. */
export function meter(){window.fetch=metered}
export const codeReady=()=>{code.got=1};
