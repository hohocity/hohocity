import {sackWeight} from "../data";
// The game HUD: title screen, toasts, quest line, minimap, prompt, pause menu, phone controls.
// Small and over the scene, Christmas palette (evergreen, cranberry, gold foil, ivory), never boxes of text.
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {boot} from "./boot";
import { playScene,amount, copy, get, set, short, usd, useStore } from "../data";
import { input, resetInput } from "./input";
import { look } from "./look";
import { hud, live, setHud, toast, useHud,hall } from "./state";
import { audioCtx, setVolume, startAudio } from "./audio";
import { greet } from "./voice";
import { Shop, openMarket } from "./Shop";
import { director, setDirector, useCard, useDirectorOn } from "./director";
import { LANDMARKS, LAKE, MAP, STREETS, SQUARE } from "./world";
import { clock } from "./sky";
import {doors,salute,unlocked} from "./advent";
import {startTour,navigate,stationTour,tours,guide,best,outings,endTour} from "./outings";
import {Verdict} from "./Verdict";
import { balance,SACK_ADDRESS,connect } from "../wallet";

const XMAS = Date.UTC(2026, 11, 25, 0, 0, 0);
const CHAR_LABEL: Record<string, string> = { elf: "Elf courier", man: "Musician", woman: "Pilot", man2:"Fisherman",tailor:"Tailor", elf2: "Workshop elf", kid: "Snow kid", santa: "Santa" };
const PICKS = ["woman", "man", "man2", "tailor"] as const;

function useTick(ms: number) { const [, f] = useState(0); useEffect(() => { const i = setInterval(() => f((x) => x + 1), ms); return () => clearInterval(i); }, [ms]); }

// ------------------------------------------------------------------ title
function Title() {
  const char = useHud((s) => s.char);
  const name = useHud((s) => s.name);
  const ready = useHud((s) => s.ready);
  const loading = !ready;
  const play = (watch = false, trade = false) => {
    const s = get();
    startAudio(s.volume, s.muted);
    setDirector(watch);
    input.enabled = !watch;
    setHud({ started: true });
    localStorage.setItem("np.char", char);
    greet();
    if(!watch&&!trade&&hud().found&&matchMedia("(pointer: coarse) and (orientation: portrait)").matches)
      setTimeout(()=>toast({who:"town",title:"Want a wider view?",text:"Turn your phone sideways at any time."}),2600);
    if (trade) { openMarket(); return; }
    if (!watch && !matchMedia("(pointer: coarse)").matches) document.querySelector<HTMLCanvasElement>(".stage canvas")?.requestPointerLock?.()?.catch(() => {});
  };
  return (
    <div className="title" role="dialog" aria-labelledby="t-h">
      <div className="title-inner">
        <p className="kicker">North Pole   /   Montra</p>
        <h1 id="t-h" className="logo">HO HO <em>HOLD</em></h1>
        <p className="lede">A Christmas town that runs on real trades. Buy, sell and build baskets of Montra coins at the SACK Exchange, then watch your order arrive in town.</p>
        <div className="picks" role="radiogroup" aria-label="Play as">
          {PICKS.map((c) => (
            <button key={c} role="radio" aria-checked={char === c} className={"pick" + (char === c ? " on" : "")} onClick={() => setHud({ char: c })}>
              <img width="320" height="342" alt="" src={`/game/portraits/${c}.webp`}/>
              <span className="pick-name">{CHAR_LABEL[c]}</span>
            </button>
          ))}
        </div>
        <div className="row">
          <button className="btn-foil" onClick={() => play(false)} disabled={loading}>{loading ? "Loading city…" : "Play"}</button>
          <button className="btn-line" onClick={() => play(false, true)} disabled={loading}>Trade</button>
          <button className="btn-line" onClick={() => play(true)} disabled={loading}>Watch</button>
          <input className="namefield" aria-label="Player name" placeholder="Your name (optional)" value={name} maxLength={18}
            onChange={(e) => { setHud({ name: e.target.value }); localStorage.setItem("np.name", e.target.value); }} />
        </div>
        <p className="keys">WASD / Arrows Move　 Mouse Look　 C Walk/jog　 Shift Sprint　 Space Jump　 F Throw　 E Use　 M Map　 B Trade</p>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ in game
function watchEvent(){
  if(!hud().inside&&!hud().menu&&!outings.id&&!live.rail.riding&&director.shot&&director.shot.until>performance.now())
    director.following=!director.following;
}
function Toasts() {
  const watching=useDirectorOn();
  useEffect(()=>{
    const key=(e:KeyboardEvent)=>{if(e.code==="KeyG"&&!e.repeat)watchEvent()};
    addEventListener("keydown",key);return ()=>removeEventListener("keydown",key);
  },[]);
  const ts = useHud((s) => s.toasts);
  return (
    <div className={watching?"toasts watch-toasts":"toasts"} aria-live="polite">
      {ts.map((t) => (
        <div key={t.id} className={"toast who-" + t.who}>
          <span className="t-title">{t.title}{t.replay && <em> · replay</em>}</span>
          {t.text && <span className="t-text">{t.text}</span>}
          {t.kind&&!director.on&&!live.rail.riding&&!outings.id&&<button className="follow-event" onClick={watchEvent}>G · Follow scene / return</button>}
        </div>
      ))}
    </div>
  );
}

function StreetLine(){
  const line=useHud(s=>s.speech);
  if(!line)return null;
  return <div className="street-line" role="status" key={line.at}><b>{line.name}</b> {line.text}</div>;
}

function Prompt() {
  const p = useHud((s) => s.prompt);
  const talking=useHud(s=>!!s.speech);
  if (!p||talking&&p.startsWith('Talk to ')) return null;
  return <div className="prompt"><kbd>{matchMedia("(pointer:coarse)").matches?"Use":"E"}</kbd><span>{p}</span></div>;
}

import {sled} from "./MiniGames";
import {paintRoute,walkingLine} from "./routeMap";
import {atlas,labels} from "./atlas";
const EXCHANGE=[-6.63,-18.14] as const;
function Minimap() {
  const ref = useRef<HTMLCanvasElement>(null);
  const big = useHud((s) => s.mapOpen);
  const inside=useHud(s=>s.inside);
  const [pin,select]=useState<{x:number;z:number;name:string;yaw:number;radius:number}>();
  useEffect(()=>{if(!big)select(undefined)},[big]);
  useEffect(()=>{if(big&&document.pointerLockElement)document.exitPointerLock?.()},[big]);
  function clickMap(e:React.MouseEvent<HTMLButtonElement>){
    if(!big||inside||outings.id||sled.run||live.rail.riding||live.cinematic){setHud({mapOpen:!big});return}
    const canvas=ref.current!,b=canvas.getBoundingClientRect(),k=canvas.width/b.width;
    const x=(e.clientX-b.left)*k-400,z=(e.clientY-b.top)*k-400,zoom=400/MAP;
    const ctx=canvas.getContext("2d")!;ctx.font="bold 15px Arial";
    const l=LANDMARKS.find(l=>{
      const [name,,u,v]=labels[l.id];
      return Math.abs(z-v*zoom)<=15&&Math.abs(x-u*zoom)<=ctx.measureText(name).width/2+9
    })??LANDMARKS.find(l=>Math.hypot(x-l.x*zoom,z-l.z*zoom)<16);
    if(l){
      const ids:Record<string,string>={stable:"stag",port:"flight",carnival:"wheel",lake:"ice",bell:"bells",furnace:"forge"};
      const tour=l.id==="terminal"?stationTour:tours.find(t=>t[0]===(ids[l.id]??l.id));
      const point:Record<string,number[]>={depot:[-5.6,-14.6],tree:[0,-8.6]};
      const [px,pz]=tour?[tour[2],tour[3]]:point[l.id]??[l.x,l.z];
      select({x:px,z:pz,name:tour?.[1]??l.name,radius:tour?2.2:Math.max(l.r,2.6),yaw:Math.atan2(px-l.x,pz-l.z)||Math.atan2(-px,-pz)});
    }else if(e.detail&&Math.hypot(x,z)/zoom<71){
      select({x:x/zoom,z:z/zoom,name:"Map pin",radius:2,yaw:Math.atan2(x,z)});
    }else setHud({mapOpen:false});
  }
  const route=(station:boolean)=>{
    guide(station?stationTour:tours.find(t=>t[0]==="loop")!);
    setHud({mapOpen:false});
  };
  useEffect(() => {
    let raf=0, last=-100;
    const draw = (now=0) => {
      raf=requestAnimationFrame(draw);
      if (now-last<(big?80:40) || hud().menu) return;
      last=now;
      const c = ref.current; if (!c) return;
      const g = c.getContext("2d")!;
      const W = c.width, Hh = c.height;
      const inside=hud().inside;
      const zoom = inside? W/27 : big ? W / (MAP * 2) : W / 64;
      const cx = big||inside ? 0 : live.player.x, cz = inside?200:big ? 0 : live.player.z;
      const rot = big ? 0 : live.camYaw;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, W, Hh);
      g.fillStyle = "#101e28"; g.fillRect(0, 0, W, Hh);
      g.translate(W / 2, Hh / 2); g.rotate(rot); g.scale(zoom, zoom); g.translate(-cx, -cz);
      atlas(g,big,zoom,rot,inside);
      if(!inside)paintRoute(g,live.player.x,live.player.z,zoom,big);
      // markers: gifts (gold), Krampus (red), burns (orange)
      for (const [, m] of live.markers) {
        if(inside||m.kind==="market")continue;
        g.save(); g.translate(m.x, m.z); g.scale(1 / zoom, 1 / zoom); g.rotate(-rot);
        g.fillStyle = m.kind==="waypoint"?"#48ebff":m.kind === "krampus" ? "#c0262f" : m.kind === "burn" ? "#e07a2a" : "#c9a04e";
        g.strokeStyle = "#fff"; g.lineWidth = 2;
        g.beginPath(); g.arc(0, 0, m.kind === "krampus" ? 7 : 6, 0, Math.PI * 2); g.fill(); g.stroke();
        g.restore();
      }
      // Out of the mini map's sight, the exchange waits on its rim.
      const [ex,ez]=EXCHANGE,away=Math.hypot(ex-cx,ez-cz);
      if(!big&&!inside&&away>27){
        g.save();g.translate(cx+(ex-cx)/away*26,cz+(ez-cz)/away*26);g.rotate(-rot);g.scale(1/zoom,1/zoom);
        g.fillStyle="#f4cf88";g.strokeStyle="#0b1c22";g.lineWidth=3;g.beginPath();g.arc(0,0,15,0,Math.PI*2);g.fill();g.stroke();
        g.fillStyle="#132a2c";g.font="bold 21px Segoe UI Symbol, sans-serif";g.textAlign="center";g.textBaseline="middle";g.fillText("◈",0,0);g.restore();
      }
      if(pin&&big){
        g.beginPath();g.arc(pin.x,pin.z,1.8,0,Math.PI*2);g.fillStyle="#ffbf37";g.fill();
        g.lineWidth=.38;g.strokeStyle="#fff";g.stroke();
      }
      // the player arrow
      g.save(); g.translate(live.player.x, live.player.z); g.scale(1 / zoom, 1 / zoom); g.rotate(-live.playerYaw + Math.PI);
      g.fillStyle = "#0f2a1e"; g.strokeStyle = "#f2dc9a"; g.lineWidth = 2;
      g.beginPath(); g.moveTo(0, -9); g.lineTo(6, 7); g.lineTo(0, 3); g.lineTo(-6, 7); g.closePath(); g.fill(); g.stroke();
      g.restore();
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, [big,pin]);
  return (
    <><button className={"minimap" + (big ? " big" : "")} onClick={clickMap} aria-label={big ? "Close the map" : "Open the map"}>
      <canvas ref={ref} width={big ? 800 : 220} height={big ? 800 : 220} />
      {!big && <span className="north" aria-hidden="true">N</span>}
    </button>
    {big&&!inside&&!outings.id&&!live.rail.riding&&!sled.run&&<div className="map-rail">
      {pin?<><strong>{pin.name}</strong>
        <button onClick={()=>{navigate(pin.name,pin.x,pin.z,pin.radius);setHud({mapOpen:false})}}>Route</button>
        <button className="instant" onClick={()=>{
          if(live.cinematic||outings.id||live.rail.riding||sled.run||hud().inside)return;
          resetInput();live.travel=pin;setHud({mapOpen:false});
        }}>Take me there</button><button aria-label="Close map" onClick={()=>setHud({mapOpen:false})}>×</button></>:<>
      <button className="instant" onClick={()=>{resetInput();setHud({mapOpen:false});hall(true)}}>◈ Enter the SACK Exchange</button>
      <button onClick={()=>route(false)}>Route to plaza tickets</button>
      <button onClick={()=>route(true)}>Route to Aurora Station</button></>}
    </div>}</>
  );
}

function Bearing(){
  useTick(100);
  const g=outings.guide;
  if(outings.id==="lens")return <div className="photo-frame" aria-hidden="true"/>;
  if(!g||hud().mapOpen||hud().inside)return null;
  const route=walkingLine(live.player.x,live.player.z);
  const target=route.length>3?route[3]:[outings.beacon.x,outings.beacon.z];
  const dx=target[0]-live.player.x,dz=target[1]-live.player.z;
  let distance=0,x=live.player.x,z=live.player.z;
  for(const [u,v] of route){distance+=Math.hypot(u-x,v-z);x=u;z=v}
  distance+=Math.hypot(outings.beacon.x-x,outings.beacon.z-z);
  const angle=Math.atan2(dx,-dz)+live.camYaw;
  return <div className="bearing"><b style={{transform:"rotate("+angle+"rad)"}}>↑</b>{g.name}　{Math.ceil(distance)} m</div>;
}
function Corner() {
  useTick(1000);
  const live_ = useStore((s) => s.live), replay = useStore((s) => s.replaying), online = useStore((s) => s.online);
  const d = Math.max(0, XMAS - Date.now());
  const h = Math.floor((clock.t * 24) % 24), m = Math.floor((clock.t * 24 * 60) % 60);
  return (
    <div className="corner">
      <div className="brandline">
        <span className="logo sm">HO HO <em>HOLD</em></span>
        <span className={"status " + (!online ? "off" : replay ? "replay" : live_ ? "live" : "")}><i />{!online ? "Offline" : replay ? "Replaying the last 24 h" : live_ ? "Live from the chain" : "Connecting"}</span>
      </div>
      <div className="chips">
        <span className="chip">{String(h).padStart(2, "0")}:{String(m).padStart(2, "0")} in town</span>
        <span className="chip">{d ? `${Math.floor(d / 864e5)}d ${Math.floor((d % 864e5) / 36e5)}h to Christmas` : "Merry Christmas"}</span>
      </div>
    </div>
  );
}

function Quest() {
  const q = useHud((s) => s.inside?"Trade at the left counter, create a composite at the right one. Pack a sack in the centre or leave through the red aisle.":s.quest);
  const found=useHud(s=>s.found),inside=useHud(s=>s.inside);
  useTick(600);
  // A new visitor's first errand. Any route, ride or challenge takes the line back.
  if(!found&&!inside&&!outings.id&&!outings.guide&&!sled.run&&!live.rail.riding)return <div className="quest first-stop">
    <span className="q-k">Start here</span><b>The SACK Exchange</b>
    <span>Trade real Montra coins here. Look for the gold light.</span>
    <button onClick={()=>openMarket()}>{matchMedia("(pointer:coarse)").matches?"Open the exchange":<><kbd>B</kbd>Open the exchange</>}</button></div>;
  return <div className="quest"><span className="q-k">Quest</span><span>{q}</span></div>;
}

function Banner() {
  const b = useHud((s) => s.banner);
  useTick(500);
  if (!b || Date.now() - b.at > 4500) return null;
  return <div className="banner"><span className="b-title">{b.title}</span><span className="b-text">{b.text}</span></div>;
}

// ------------------------------------------------------------------ the menu
function Menu() {
  const menu = useHud((s) => s.menu);
  const [tab, setTab] = useState("sack");
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (live.cinematic||hud().menu === "shop" || e.repeat || e.defaultPrevented) return;
      if(e.code==="KeyB"&&!hud().menu&&hud().ready&&hud().started) {openMarket();return;}
      if (e.code === "Escape" && hud().mapOpen) {setHud({mapOpen:false});return;}
      if (e.code === "Escape" && hud().started) { const open = !hud().menu; setHud({ menu: open ? "open" : null }); input.enabled = !open && !director.on; if (open) document.exitPointerLock?.(); }
      if (e.code === "Tab" && hud().started && !hud().menu) { e.preventDefault(); const open = !hud().menu; setHud({ menu: open ? "open" : null }); input.enabled = !open && !director.on; if (open) { document.exitPointerLock?.(); setTab("lists"); } }
    };
    addEventListener("keydown", k); return () => removeEventListener("keydown", k);
  }, []);
  useEffect(() => { if (menu) resetInput();if(menu==="activities")setTab("activities"); }, [menu]);
  if (!menu || menu === "shop") return null;
  const close = () => { setHud({ menu: null }); input.enabled = !director.on; };
  function travel(t:typeof tours[number],instant:boolean){
    if(live.rail.riding||sled.run||live.cinematic)return;
    if(outings.id)endTour();
    if(director.on)setDirector(false);
    if(hud().inside)hall(false);
    resetInput();setHud({mapOpen:false});
    if(instant){
      live.travel={name:t[1],x:t[2],z:t[3],yaw:t[0]==="lights"?Math.PI:Math.atan2(-t[2],-t[3])};
    }else guide(t);
    close();input.enabled=true;
  }
  const TABS: [string, string][] = [["sack", "SACK Exchange"],["activities","Activities"],["advent","Advent"],["activity","Live activity"], ["lists", "Town records"], ["house", "My house"],["verdict","Santa’s verdict"], ["how", "How it works"], ["settings", "Settings"]];
  return (
    <div className="menu" role="dialog" aria-label="Menu">
      <div className="menu-card">
        <nav className="tabs" aria-label="Menu sections">
          {TABS.map(([k, l]) => <button key={k} className={"tab" + (tab === k ? " on" : "")} aria-pressed={tab === k} onClick={() => setTab(k)}>{l}</button>)}
          <button className="tab resume" onClick={close}>Back to town</button>
        </nav>
        <div className="menu-body" key={tab}>
          {tab==="advent"&&<Advent/>}
          {tab==="activities"&&<section><h2 className="m-h">Winter activities</h2>
            <p className="m-lede">{live.rail.riding||sled.run?"Finish your ride to travel.":"Walk the purple route or travel instantly. Press E or tap Use when you arrive."}</p>
            <button className="btn-line" onClick={()=>setTab("advent")}>21–25 Dec · Open Advent</button>
            {outings.id&&<button className="btn-line" onClick={()=>{endTour();close()}}>End current activity</button>}
            <div className="itinerary routes">{tours.map(t=><article key={t[0]}>
              <b>{t[1]} {best(t[0])&&" · "+best(t[0])+(t[0]==="flight"?"/5":"s")}</b><span>{t[4]}</span>
              <div><button disabled={live.rail.riding||!!sled.run} onClick={()=>travel(t,false)}>Walk</button>
              <button disabled={live.rail.riding||!!sled.run} onClick={()=>travel(t,true)}>Take me there</button></div>
            </article>)}</div>
          </section>}
          {tab==="activity"&&<Ledger/>}
          {tab === "sack" && <SackTab />}
          {tab === "lists" && <ListsTab />}
          {tab === "house" && <HouseTab />}
          {tab==="verdict"&&<Verdict/>}
          {tab === "how" && <HowTab />}
          {tab === "settings" && <SettingsTab />}
        </div>
      </div>
    </div>
  );
}

import {lineFor,plotOf} from "./Events";
import {eventKey,fresh} from "./sceneRules";
function Alerts(){
  const feed=useStore(s=>s.feed),menu=useHud(s=>s.menu),ready=useHud(s=>s.ready);
  const announced=useRef(new Set<string>());
  useEffect(()=>{
    if(!ready||menu)return;
    for(const e of feed.slice().reverse()){
      const key=eventKey(e);
      if(announced.current.has(key)||!fresh(e,Date.now()))continue;
      announced.current.add(key);
      toast({who:e.kind==="burn"?"elf":"santa",...lineFor(e),kind:e.kind});
    }
    if(announced.current.size>400)announced.current=new Set(feed.map(eventKey));
  },[feed,menu,ready]);
  return null;
}
function Ledger(){
  const feed=useStore(s=>s.feed),history=useStore(s=>s.history);
  const [view,choose]=useState("All");
  const keys=new Set(feed.map(eventKey));
  const all=[...feed,...history.filter(e=>!keys.has(eventKey(e)))].sort((a,b)=>b.t-a.t);
  const big=all.find(e=>e.x?.dailyRecord||(e.usd??0)>=250)??all.find(e=>["buy","mint","pool_buy","burn","buyback"].includes(e.kind));
  const events=all.filter(e=>view==="All"||(view==="Burns"?["burn","buyback"].includes(e.kind):["buy","pool_buy"].includes(e.kind)||e.kind==="mint"&&e.x?.raw==="buy"));
  return <section><h2 className="m-h">Village dispatches</h2>
    <p className="m-lede">Recent activity · Basket buys from $10. Select a transaction to copy its hash.</p>
    <div className="shop-chips">{["All","Buys","Burns"].map(v=><button key={v} aria-pressed={view===v} onClick={()=>choose(v)}>{v}</button>)}</div>
    {big&&<button className="btn-line" onClick={()=>{
      if(outings.id)endTour();if(hud().inside)hall(false);
      setHud({menu:null,banner:null,toasts:[]});input.enabled=false;setDirector(true);
      playScene({...big,replay:true});
    }}>Replay {big.x?.dailyRecord||(big.usd??0)>=250?"last big event":"latest scene"} · {big.sym} ↗</button>}
    {!events.length&&<p>No matching transactions in the recent feed.</p>}
    {events.map(e=><button key={e.tx+":"+e.kind+e.tok} className="dispatch" onClick={()=>copy(e.tx!)}>
      <b>{keys.has(eventKey(e))?"This visit":"History"} · {new Date(e.t).toLocaleString()} · {lineFor(e).title}</b>
      <span>{lineFor(e).text}</span><small>{short(e.tx)}</small></button>)}
    </section>
}
function SackTab() {
  const st = useStore((s) => s.state);
  const sack = st?.sack;
  const legs = (st?.legs ?? []).filter((l) => !l.reward).sort((a, b) => b.w - a.w);
  return (
    <section>
      <h2 className="m-h">Santa's Sack</h2>
      <p className="m-lede">One token holding {legs.length} Montra tokens. The market shows each token’s current weight and reward currency.</p>
      <div className="sackrow">
        <div className="stat"><span className="k">A share holds</span><b className="mono">{sack?.value?.trusted?usd(sack.value.usd,2):"Pending"}</b></div>
        <div className="stat"><span className="k">Holder Hill</span><b>Be the next light</b></div>
        <div className="stat"><span className="k">Basket paid out, 24 h</span><b className="mono">{usd(st?.ambient.rewards24Usd)}</b></div>
        <div className="stat"><span className="k">Burns, last hour</span><b className="mono">{st?.ambient.burnsLastHour ?? 0}</b></div>
      </div>
      <button className="btn-foil" onClick={()=>openMarket()}>Open SACK market</button>
      <table className="basket">
        <thead><tr><th>Token</th><th className="r">Weight</th><th className="r">Mcap</th><th className="r">Holders</th><th className="r">24 h</th><th>Pays holders</th></tr></thead>
        <tbody>{legs.map((l) => (
          <tr key={l.a}>
            <td><b>{l.s}</b> <button className="addr mono" onClick={() => copy(l.a)} title="Copy the contract address">{short(l.a)}</button></td>
            <td className="r mono">{sackWeight(sack,l.a)}</td><td className="r mono">{usd(l.mcapUsd)}</td><td className="r mono">{l.holders?.toLocaleString("en-US")}</td>
            <td className={"r mono " + ((l.change24hPct ?? 0) >= 0 ? "pos" : "neg")}>{(l.change24hPct ?? 0) >= 0 ? "+" : ""}{(l.change24hPct ?? 0).toFixed(1)}%</td>
            <td>{l.claim&&l.s!=="MONTRA" ? `${((l.feePips ?? 0) / 1e4).toFixed(2)}% fee, in ${l.quote?.s ?? "HYPE"}` : "House token"}</td>
          </tr>
        ))}</tbody>
      </table>
    </section>
  );
}

function ListsTab() {
  const b = useStore((s) => s.boards);
  const L = (t: string, rows: { wallet: string; usd: number; n: number }[], empty: string, naughty = false) => (
    <div className={"list" + (naughty ? " naughty" : "")}>
      <h3>{t}</h3>
      <ol>{rows.slice(0, 8).map((r, i) => <li key={r.wallet}><span className="rk">{i + 1}</span><button className="addr mono" onClick={() => copy(r.wallet)}>{short(r.wallet)}</button><span className="mono">{usd(r.usd)}</span></li>)}
        {!rows.length && <li className="empty">{empty}</li>}</ol>
    </div>
  );
  return (
    <section>
      <h2 className="m-h">Town records</h2>
      <p className="m-lede">The last seven days of the sack's tokens, from the chain and Montra's trade history.</p>
      <div className="lists">
        {L("Biggest burners", b?.burners ?? [], "No burns yet this week.")}
        {L("Biggest buyers", b?.buyers ?? [], "No buys yet.")}
        {L("Biggest dumpers", b?.dumpers ?? [], "Nobody dumped this week.", true)}
      </div>
    </section>
  );
}

function HouseTab() {
  const wallet = useStore((s) => s.wallet);
  const [v, setV] = useState(wallet ?? "");
  const [err, setErr] = useState<string | null>(null);
  const [status,show]=useState(""),[busy,wait]=useState(false),[nonce,retry]=useState(0);
  useEffect(()=>{
    if(!wallet)return;
    let current=true;
    show("Reading SACK balance…");
    balance(SACK_ADDRESS,wallet as `0x${string}`).then(n=>{
      if(current)show(n>0n?"This wallet holds SACK. Follow the route to its hill plot.":"This wallet holds no SACK. Visit Holder Hill and be the next light.");
    }).catch(()=>{if(current)show("Balance unavailable. Select Find my house to retry.")});
    return ()=>{current=false};
  },[wallet,nonce]);
  const save = (w: string) => { if (!/^0x[0-9a-fA-F]{40}$/.test(w)) { setErr("That is not a wallet address: 0x and 40 characters."); return; } setErr(null); localStorage.setItem("np.wallet", w.toLowerCase()); set({ wallet: w.toLowerCase() });retry(n=>n+1); };
  return (
    <section>
      <h2 className="m-h">My house</h2>
      <p className="m-lede">Paste an address or connect to check your SACK balance and find your plot. No signature needed.</p>
      <form className="walletform" onSubmit={(e) => { e.preventDefault(); save(v.trim()); }}>
        <label className="field wide"><span>Wallet address</span><input value={v} onChange={(e) => setV(e.target.value)} placeholder="0x…" spellCheck={false} /></label>
        <button className="btn-foil" type="submit">Find my house</button>
        <button className="btn-line" type="button" disabled={busy} onClick={async () => {
          wait(true);setErr(null);
          try {const a=await connect();setV(a);save(a)}
          catch(e){setErr((e as Error).message||"Wallet connection cancelled.")}
          finally{wait(false)}
        }}>{busy?"Check your wallet…":"Connect wallet"}</button>
      </form>
      {err && <p className="note neg" role="alert">{err}</p>}
      {wallet&&<><p role="status" className="note"><b>{short(wallet)}</b> · {status}</p>
      <button className="btn-line" onClick={()=>{
        if(outings.id)endTour();if(hud().inside)hall(false);
        const {p}=plotOf(wallet);setDirector(false);setHud({menu:null});input.enabled=true;
        navigate("Holder Hill",p.x+Math.sin(p.yaw)*3.35,p.z+Math.cos(p.yaw)*3.35);
      }}>Take me there</button></>}
    </section>
  );
}

function Advent(){
  useTick(1000);
  const v=useStore(s=>s.online?s.state?.ambient.vol24Usd:undefined);
  function enter(i:number){
    if(!unlocked(i)||live.rail.riding)return;
    const id=doors[i][0];
    if(outings.id)endTour();
    if(hud().inside)hall(false);
    setHud({menu:null,banner:null});input.enabled=id!=="finale";
    setDirector(id==="finale");
    if(id==="finale")window.dispatchEvent(new Event("christmasSalute"));
    else startTour(tours.find(t=>t[0]===id)!,true);
  }
  return <section><h2 className="m-h">Five nights in the city</h2>
    <p className="m-lede">A new door opens each midnight UTC, December 21–25, 2026. Come back to beat your time.</p>
    {live.rail.riding&&<p>Step off the train to enter.</p>}
    <div className="itinerary advent">{doors.map(([id,name,description],i)=>{
      const record=best("advent26."+id),open=unlocked(i),show=id==="finale";
      const status=!open?"Locked":show?v==null?"Waiting for volume":usd(v)+" · "+salute(v)+" bursts · Watch":"Play"+(record?" · Best "+record+" s":"");
      return <button key={id} disabled={!open||live.rail.riding||(show&&v==null)} onClick={()=>enter(i)}>
        <b>Dec {21+i}　{name}</b><span>{description}</span><strong>{status}</strong></button>
    })}</div></section>;
}
function HowTab() {
  const rows: [string, string][] = [
    ["SACK Exchange","The building under the gold light in the north square. Buy and sell any Montra coin, trade SACK, or create your own composite. Walk in, press B, or tap Trade from anywhere."],
    ["Controls","Move with WASD or arrows. Look around with the mouse or touch. E interacts and F throws. Space or Exit ends a challenge."],
    ["Santa's sleigh", "A basket buy worth $10 or more sends a gift to Holder Hill. Press E to collect its card."],
    ["Krampus", "On large sells he runs from his cave to the tree to steal a present. Three snowballs send him home."],
    ["North Pole Express", "Follow Factory Road to the ticket counter on the left under the railway. Press E or tap Use to ride. Press again to step off."],
    ["The furnace", "On a burn, an elf pushes a coal cart to the fire. Santa shovels on a MONTRA buyback. You can stoke the fire yourself with E or Use."],
    ["The bell", "A harvest: every token's rewards collected into the sack. Presents fall by the tree."],
    ["The tree", "Ornaments are the tokens inside, sized by weight. Lights count holders."],
    ["Snow and aurora", "Snow is the basket's 24 h volume. The aurora is its 24 h change: green up, amber down."],
    ["Live activity", "New basket buys from $10 trigger alerts. Quiet periods stay quiet."],
  ];
  return <section><h2 className="m-h">How it works</h2><dl className="how">{rows.map(([a, b]) => <div key={a}><dt>{a}</dt><dd>{b}</dd></div>)}</dl></section>;
}

function SettingsTab() {
  const ultra = useStore(s=>s.ultra);
  const vol = useStore((s) => s.volume), muted = useStore((s) => s.muted), low = useStore((s) => s.lowGfx);
  return (
    <section>
      <h2 className="m-h">Settings</h2>
      <div className="settings">
        <label className="setting"><span>Volume</span><input type="range" min={0} max={1} step={0.05} value={vol} onChange={(e) => { set({ volume: +e.target.value }); localStorage.setItem("np.vol", e.target.value); setVolume(+e.target.value, muted); }} /></label>
        <button className="btn-line" aria-pressed={muted} onClick={() => { set({ muted: !muted }); localStorage.setItem("np.muted", !muted ? "1" : "0"); setVolume(vol, !muted); }}>{muted ? "Sound off" : "Sound on"}</button>
        <button className="btn-line" disabled={muted || vol===0} onClick={()=>greet()}>Test voice</button>
        <label className="setting">Graphics
          <select value={low?"low":ultra?"4k":"high"} onChange={e=>{
            const q=e.target.value;
            set({lowGfx:q==="low",ultra:q==="4k"});
            localStorage.setItem("np.low",q==="low"?"1":"0");
            localStorage.setItem("np.ultra",q==="4k"?"1":"0");
          }}>
            <option value="low">Performance</option><option value="high">Auto · smooth</option><option value="4k">Ultra · up to 4K</option>
          </select>
        </label>
      </div>
      <h3 className="m-sub">Credits</h3>
      <p className="note">Characters from Grab3D, animations and town kit from Quaternius, materials and lighting from Poly Haven (CC0).
        Voices (Jacob L., Minty, Lord Nyx), sound effects and the Winter Village Waltz: ElevenLabs. Market data: Montra API and the Elysium RPC.
        A fan-made entry for the Montra Composites Competition. Not financial advice.</p>
    </section>
  );
}

// ------------------------------------------------------------------ phone controls
function RideView(){
  useHud(s=>s.quest);
  if(outings.id!=="wheel"&&outings.id!=="loop")return null;
  return <button className="ride-view" onClick={()=>{input.throw=true}}>
    <kbd>F</kbd> {outings.exterior?"First person":"Third person"}</button>;
}
function Touch() {
  useHud(s=>s.prompt);useHud(s=>s.quest);
  const stick = useRef<HTMLDivElement>(null), knob = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const s = stick.current!; let id: number | null = null; let cx = 0, cy = 0;
    const start = (e: PointerEvent) => { id = e.pointerId; const r = s.getBoundingClientRect(); cx = r.left + r.width / 2; cy = r.top + r.height / 2; s.setPointerCapture(id); move(e); };
    const move = (e: PointerEvent) => { if (e.pointerId !== id) return; const dx = (e.clientX - cx) / 50, dy = (e.clientY - cy) / 50; const m = Math.min(1, Math.hypot(dx, dy)); const a = Math.atan2(dy, dx); input.stickX = Math.cos(a) * m; input.stickY = Math.sin(a) * m; input.sprint = m > 0.95; if (knob.current) knob.current.style.transform = `translate(${input.stickX * 40}px, ${input.stickY * 40}px)`; };
    const end = (e: PointerEvent) => { if (e.pointerId !== id) return; id = null; input.stickX = input.stickY = 0; input.sprint = false; if (knob.current) knob.current.style.transform = ""; };
    s.addEventListener("pointerdown", start); s.addEventListener("pointermove", move); s.addEventListener("pointerup", end); s.addEventListener("pointercancel", end);
    // look: drag anywhere on the right half of the screen
    let lid: number | null = null, lx = 0, ly = 0;
    const ls = (e: PointerEvent) => { if (lid !== null && look.held || !input.enabled || e.pointerType !== "touch" || e.clientX < innerWidth * 0.45 || (e.target as HTMLElement).closest("button")) return; lid = e.pointerId; lx = e.clientX; ly = e.clientY; look.start(e.timeStamp); };
    const lm = (e: PointerEvent) => { if (e.pointerId !== lid) return; look.move(e.clientX - lx, e.clientY - ly, e.timeStamp, innerWidth); lx = e.clientX; ly = e.clientY; };
    const le = (e: PointerEvent) => { if (e.pointerId === lid) { lid = null; look.end(e.timeStamp); } };
    addEventListener("pointerdown", ls); addEventListener("pointermove", lm); addEventListener("pointerup", le); addEventListener("pointercancel",le);
    return () => { removeEventListener("pointerdown", ls); removeEventListener("pointermove", lm); removeEventListener("pointerup", le);removeEventListener("pointercancel",le); };
  }, []);
  return (
    <div className="touch">
      <div className="stick" ref={stick} aria-hidden="true"><div className="knob" ref={knob} /></div>
      <div className="tbtns">
        <button className="tbtn" onPointerDown={() => (input.jump = true)}>{outings.id?"Exit":"Jump"}</button>
        <button className="tbtn" onPointerDown={() => (input.throw = true)}>{["wheel","loop"].includes(outings.id)?"View":"Throw"}</button>
        <button className="tbtn gold" onPointerDown={() => (input.interact = true)}>Use</button>
      </div>
    </div>
  );
}

function SceneCard() {
  const c = useCard();
  const on = useDirectorOn();
  if (!on || !c) return null;
  return (
    <div className={"scard tone-" + (c.tone ?? "gold")} key={c.at} aria-live="polite">
      <i className="scard-rule" aria-hidden="true" />
      <p className="scard-k">{c.kicker}</p>
      <p className="scard-t">{c.title}</p>
      {c.text && <p className="scard-x">{c.text}</p>}
    </div>
  );
}
function ModeSwitch() {
  const change=(watch:boolean)=>{
    resetInput();setHud({menu:null,packing:0,stall:null,mapOpen:false});
    setDirector(watch);input.enabled=!watch;if(watch)document.exitPointerLock?.();
  };
  const on = useDirectorOn();
  useEffect(() => {
    resetInput();
    const k = (e: KeyboardEvent) => { if (!e.repeat && (e.key === "v" || e.key === "V") && !hud().menu) { const w = !on; setDirector(w); input.enabled = !w; if (w) document.exitPointerLock?.(); } };
    addEventListener("keydown", k); return () => removeEventListener("keydown", k);
  }, [on]);
  return (
    <div className="modes" role="group" aria-label="Mode">
      <button aria-pressed={!on} onClick={()=>change(false)}>Play</button>
      <button className="market-link" onClick={()=>openMarket()}><i aria-hidden="true">◈</i>Trade</button>
      <button aria-pressed={on} onClick={()=>change(true)}>Watch</button>
    </div>
  );
}

export function GameHud() {
  const opened=useSyncExternalStore(boot.subscribe,()=>boot.done);
  const started = useHud((s) => s.started);
  const watching = useDirectorOn();
  const packing=useHud(s=>s.packing);
  const audioOn = useStore(s=>s.audioOn);
  const muted = useStore(s=>s.muted);
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    if (q.has("market")||q.has("trade")) { setHud({started:true}); openMarket(); }
    else if (q.has("play") || q.has("watch")) { input.enabled = !director.on; setHud({ started:true }); }
  }, []);
  useEffect(() => {
    if (!started) return;
    const sync = () => set({audioOn:audioCtx()?.state === "running"});
    const unlock = () => {
      if(audioCtx()?.state==="running")return;
      const s=get(), fresh=!audioCtx();
      startAudio(s.volume,s.muted);
      if(fresh && !s.muted) void greet();
      const ctx=audioCtx();
      if(ctx) ctx.onstatechange=sync;
      sync();
    };
    const ctx=audioCtx();
    if(ctx) ctx.onstatechange=sync;
    sync();
    addEventListener("pointerdown",unlock); addEventListener("keydown",unlock);
    return ()=>{ removeEventListener("pointerdown",unlock);removeEventListener("keydown",unlock);if(audioCtx())audioCtx()!.onstatechange=null; };
  }, [started]);
  const coarse = typeof matchMedia !== "undefined" && matchMedia("(pointer: coarse)").matches;
  // The title waits, finished, behind the loading screen.
  if (!started) return <div inert={!opened}><Title /></div>;
  return (
    <>
      {!packing && <>
      <Corner />
      {!audioOn && !muted && <button className="enable-sound" onClick={()=>startAudio(get().volume,false)}>Enable sound</button>}
      <ModeSwitch />
      <SceneCard />
      {!watching && <Quest />}
      {!watching && <><Minimap/><Bearing/></>}
      <Alerts/><Toasts/>{!watching&&<RideView/>}
      <Banner />
      {!watching && <><Prompt/><StreetLine/></>}
      {!watching && <div className="crosshair" aria-hidden="true" />}
      <button className={"menubtn"+(watching?" watch":"")} onClick={() => { setHud({ menu: "activities" }); input.enabled = false; document.exitPointerLock?.(); }}>{watching?"Menu":"Menu · Activities"}</button>
      {coarse && !watching && <Touch />}
      <Menu />
      </>}
      <Shop />
    </>
  );
}
export { amount };
