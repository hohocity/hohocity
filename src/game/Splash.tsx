import {useEffect,useState} from "react";

// The first thing on screen. index.html paints the same markup before any script has run.
export function Splash(){
  const [wait,setWait]=useState(0);
  useEffect(()=>{
    const slow=setTimeout(()=>setWait(1),15000),stuck=setTimeout(()=>setWait(2),50000);
    return ()=>{clearTimeout(slow);clearTimeout(stuck)};
  },[]);
  return <div className="loader splash" role="status" aria-label="Loading HO HO HOLD">
    <div className="ld-vista"/>
    <header>Montra <span/> North Pole</header>
    <div className="ld-wordmark">HO HO <em>HOLD</em></div>
    {wait>0&&<div className="ld-slow">Slow connection. The town is still on its way.
      {wait>1&&<a className="btn-line" href={location.pathname+location.search}>Try again</a>}</div>}
  </div>;
}

/** Only after every attempt failed. It keeps trying in the background, so it can also go away by itself. */
export function Closed({graphics,retry}:{graphics:boolean;retry:()=>void}){
  useEffect(()=>{
    const wake=()=>{if(!document.hidden)retry()};
    const timer=setInterval(wake,20000);
    addEventListener("online",wake);document.addEventListener("visibilitychange",wake);
    return ()=>{clearInterval(timer);removeEventListener("online",wake);document.removeEventListener("visibilitychange",wake)};
  },[retry]);
  return <main className="closed">
    <div className="ld-vista"/>
    <div className="closed-card">
      <div className="ld-wordmark">HO HO <em>HOLD</em></div>
      <h1>{graphics?"3D graphics are off in this browser":"The town didn’t finish loading"}</h1>
      <p>{graphics
        ?"Open hohocity.xyz in Safari or Chrome. On a computer, turn on graphics acceleration in the browser’s system settings, then restart it."
        :"Check your connection. The game tries again by itself as soon as you’re back online."}</p>
      <div className="row"><button className="btn-foil" onClick={retry}>Try again</button><a className="btn-line" href="/?sack">SACK dashboard</a><a className="btn-line" href="/?verdict">Santa’s verdict</a></div>
    </div>
  </main>;
}
