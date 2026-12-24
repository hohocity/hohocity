import {useEffect,useRef,useState} from "react";
import {boot} from "./boot";

// The loading screen. It is on screen from the first paint (index.html holds the same markup) until the town has
// been drawn. The dial, the counter and the time left all come from boot.ts, which measures this device's real work.
const PHASE:Record<string,string>={download:"Bringing in the town",stalled:"Waiting for your connection",models:"Unpacking the crates",
  build:"Raising the houses",shaders:"Lighting the lamps",frames:"Opening the gates",done:"Welcome"};
function wait(s:number){
  if(s<1.5)return "Almost there";
  if(s<55)return `About ${Math.ceil(s)} s left`;
  return `About ${Math.ceil(s/60)} min left`;
}
export function Loader(){
  const [gone,setGone]=useState(boot.done),[slow,setSlow]=useState(0);
  const root=useRef<HTMLDivElement>(null),count=useRef<HTMLSpanElement>(null),arc=useRef<SVGCircleElement>(null),head=useRef<SVGGElement>(null),
    phase=useRef<HTMLSpanElement>(null),size=useRef<HTMLSpanElement>(null),left=useRef<HTMLSpanElement>(null);
  useEffect(()=>{
    if(boot.done)return;
    let raf=0,seen=0,number=-1,seconds=0,said=-1e4,was="",last=performance.now(),still=0,note=0,leaving=0;
    const frame=(now:number)=>{
      if(!root.current)return;
      raf=requestAnimationFrame(frame);
      const dt=Math.min(.25,(now-last)/1000);last=now;
      const s=boot.read();
      // Glide between readings, and always close the last stretch to 100 in view.
      seen=s.phase==="done"?Math.min(1,seen+Math.max(dt*2.4,(1-seen)*dt*9)):seen+(s.value-seen)*(1-Math.exp(-dt*7));
      const n=Math.min(s.phase==="done"&&seen>.9995?100:99,Math.floor(seen*100+1e-6));
      if(n!==number){number=n;count.current!.textContent=String(n);root.current!.setAttribute("aria-valuenow",String(n))}
      arc.current!.style.strokeDashoffset=String(100-seen*100);
      head.current!.setAttribute("transform",`rotate(${seen*360})`);
      if(s.seconds!==null)seconds=seconds?seconds+(s.seconds-seconds)*(1-Math.exp(-dt*3)):s.seconds;
      if(now-said>400||s.phase!==was){
        said=now;was=s.phase;
        phase.current!.textContent=PHASE[s.phase];
        size.current!.textContent=s.phase==="download"||s.phase==="stalled"?`${s.got.toFixed(1)} of ${s.total.toFixed(1)} MB`:"";
        left.current!.textContent=s.phase==="done"?"Ready":s.phase==="stalled"?"":seconds?wait(seconds):"Timing your device";
      }
      still=s.phase==="stalled"?still+dt:0;
      const next=still>40?2:still>12?1:0;
      if(next!==note){note=next;setSlow(next)}
      if(n===100&&!leaving)leaving=window.setTimeout(()=>{root.current?.classList.add("out");window.setTimeout(()=>setGone(true),520)},260);
    };
    raf=requestAnimationFrame(frame);
    return ()=>{cancelAnimationFrame(raf);clearTimeout(leaving)};
  },[]);
  if(gone)return null;
  return <div ref={root} className="loader" role="progressbar" aria-label="Loading HO HO HOLD" aria-valuemin={0} aria-valuemax={100} aria-valuenow={0}>
    <div className="ld-vista"/>
    <LoaderSnow/>
    <header>Montra <span/> North Pole</header>
    <div className="ld-compass">
      <svg className="ld-turn" viewBox="-128 -128 256 256" aria-hidden="true"><g fill="none" stroke="currentColor">
        <circle r="92" strokeDasharray="1 4.352" opacity=".6"/>
        {Array.from({length:6},(_,i)=><path key={i} transform={"rotate("+i*60+")"} d="M0 -44V-80M0 -80L-5 -71L0 -62L5 -71ZM-13 -72L0 -58L13 -72M-10 -56L0 -46L10 -56" opacity=".34"/>)}
      </g></svg>
      <svg viewBox="-128 -128 256 256" aria-hidden="true"><g fill="none" stroke="currentColor">
        <circle r="104" opacity=".24" strokeWidth="1"/>
        <circle ref={arc} className="ld-dial" r="104" pathLength="100" strokeDasharray="100" style={{strokeDashoffset:100}} transform="rotate(-90)"/>
        {Array.from({length:12},(_,i)=><path key={i} transform={"rotate("+i*30+")"} d={i%3?"M0 -110V-113":"M0 -110V-119"} opacity=".7"/>)}</g>
        <g ref={head}><path className="ld-star" d="M0 -119L2.6 -106.6L15 -104L2.6 -101.4L0 -89L-2.6 -101.4L-15 -104L-2.6 -106.6Z"/></g>
      </svg>
      <div className="ld-count"><span ref={count}>0</span><i>%</i></div>
    </div>
    <div className="ld-wordmark">HO HO <em>HOLD</em></div>
    <footer><span><span ref={phase}>Bringing in the town</span><small ref={size}/></span><b ref={left}>Timing your device</b></footer>
    {slow>0&&<div className="ld-slow">Slow connection. The town is still on its way.
      {slow>1&&<a className="btn-line" href={location.pathname+location.search}>Try again</a>}</div>}
  </div>;
}

/** soft snow falling over the loader (paused under reduced motion) */
function LoaderSnow(){
  const ref=useRef<HTMLCanvasElement>(null);
  useEffect(()=>{
    const c=ref.current;if(!c)return;
    const g=c.getContext("2d")!,still=matchMedia("(prefers-reduced-motion: reduce)").matches,s=Math.min(devicePixelRatio,2);
    const fit=()=>{c.width=innerWidth*s;c.height=innerHeight*s};
    fit();addEventListener("resize",fit);
    const flakes=Array.from({length:110},()=>({x:Math.random(),y:Math.random(),r:.6+Math.random()*2.2,v:.02+Math.random()*.05,w:Math.random()*6}));
    let raf=0,t=0,last=performance.now();
    const draw=(now:number)=>{
      const dt=Math.min(.05,(now-last)/1000);last=now;t+=dt;
      g.clearRect(0,0,c.width,c.height);
      for(const f of flakes){
        if(!still){f.y+=f.v*dt*(.6+f.r/3);if(f.y>1.02){f.y=-.02;f.x=Math.random()}}
        g.globalAlpha=.25+f.r/4;g.fillStyle=f.r>2?"#f2dc9a":"#f6efe2";
        g.beginPath();g.arc((f.x+Math.sin(t*.6+f.w)*.006)*c.width,f.y*c.height,f.r*s,0,Math.PI*2);g.fill();
      }
      if(!still)raf=requestAnimationFrame(draw);
    };
    raf=requestAnimationFrame(draw);
    return ()=>{cancelAnimationFrame(raf);removeEventListener("resize",fit)};
  },[]);
  return <canvas ref={ref} className="ld-snow" aria-hidden="true"/>;
}
