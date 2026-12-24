// HO HO HOLD: the game root. Canvas + physics world + the town + the player + the live chain events, with the HUD on top.
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Physics } from "@react-three/rapier";
import "./air";
import { EffectComposer, Bloom, N8AO, SMAA, ToneMapping } from "@react-three/postprocessing";
import { useCallback, useLayoutEffect, Suspense, useEffect, useRef, useState } from "react";
import { ToneMappingMode } from "postprocessing";
import * as THREE from "three";
import { useStore } from "../data";
import { Deliveries } from "./Deliveries";
import { Activities } from "./Activities";
import { LocalLights } from "./LocalLights";
import { Districts } from "./Districts";
import { RailSquare } from "./RailSquare";
import { ExchangeStar } from "./ExchangeStar";
import { TradingPost } from "./TradingPost";
import { Garlands, Market } from "./Market";
import { Atmos } from "./Atmos";
import type { CastName } from "./assets";
import { bindInput } from "./input";
import { Player } from "./Player";
import { live, hud, setHud, useHud } from "./state";
import { townParts } from "./Town3";
import { Landmarks } from "./Landmarks";
import { Furnace } from "./Furnace";
import { Events } from "./Events";
import { MiniGames } from "./MiniGames";
import {ColdAir} from "./ColdAir";
import { Npcs } from "./Npcs";
import {Build,Hold,Unpack,Warm} from "./Opening";
import {HDRI,MODELS,TEXTURES} from "./bootList";
import {boot} from "./boot";
import { GameHud } from "./Hud";
import { DirectorCam } from "./DirectorCam";
import { useDirectorOn } from "./director";

import {ExchangeHall} from "./ExchangeHall";
import {useEnvironment} from "@react-three/drei";
import {useGLTF} from "./gltf";
import {townModel} from "./townCache";
import {lean} from "./device";
import {fetchImages,revive} from "./textureStream";
import {ContextGuard,Veil,createRenderer} from "./Recovery";
import {Mirror} from "./Mirror";
import {LampAir} from "./LampAir";
import {Finish} from "./Finish";
import {endTour,outings} from "./outings";
import {sled} from "./state";
// Ask for every file at once. Unpack in Opening.tsx waits for them.
const models=MODELS;
const sky={files:HDRI};
function fetchAll(){
  for(const path of models)useGLTF.preload(path);
  useEnvironment.preload(sky);
  fetchImages(TEXTURES);
  void townModel().then(url=>useGLTF.preload(url));
}
fetchAll();
/** drop failed downloads so the next attempt asks for them again */
export function forget(){
  for(const path of [...models,"/game/chars/woman2.glb","/game/chars/krampus.glb"])useGLTF.clear(path);
  useEnvironment.clear(sky);
  void townModel().then(url=>{useGLTF.clear(url);fetchAll()});
}
// A new renderer mounts the scene from scratch. Put the player back on the same spot.
function keepPlace(){
  if(!hud().started||live.player.z===100)return;
  if(outings.id)endTour();
  live.rail.riding=false;sled.run=null;
  live.warp={x:live.player.x,z:live.player.z,yaw:live.camYaw};
}
// A slow frame at load or after tab restore should never change the settings.
// Respond only to sustained pressure. Keep the DOM HUD at native resolution.
function Resolution({scale,change,extras,ease}:{scale:number;change:(s:number)=>void;extras:number;ease:()=>void}){
  const stats=useRef({ms:0,n:0,bad:0,spare:0,warm:3});
  useFrame((_,dt)=>{
    const s=stats.current;
    if(document.hidden||!hud().ready||dt>.25){s.ms=s.n=0;s.warm=1;return;}
    if(s.warm>0){s.warm-=dt;return;}
    s.ms+=dt;s.n++;
    if(s.ms<1)return;
    const hz=s.n/s.ms;
    s.n=s.ms=0;
    s.bad=hz<36?2:hz<51?s.bad+1:0;
    // A refresh cap (typically 30 Hz on battery) cannot be fixed by
    // repeatedly shrinking the image. Keep a readable resolution.
    if(hz>27&&hz<31&&scale<=.8){s.bad=0;return}
    s.spare=hz>58?s.spare+1:0;
    if(s.bad>=2 && extras>0){
      // A sharp picture matters more than the costly passes. Give those up first, for the rest of the visit.
      ease();
    }else if(s.bad>=2 && scale>.66){
      change(Math.max(.66,Math.round(scale*(hz<36?.77:.87)*100)/100));
    }else if(s.spare>=12 && scale<1){
      change(Math.min(1,scale+.08));
    }else return;
    s.bad=s.spare=0;
    s.warm=2;
  });
  return null;
}

/** Before Play: a slow crane shot circling the town at golden height, looking at the tree. */
// scripts/shoot.mjs places the camera itself. It has to speak last, after the player's own camera. Never in the site.
function FilmCam(){
  useFrame(({camera})=>{(window as Window & {filmCamera?:(camera:THREE.Camera)=>void}).filmCamera?.(camera)},.4);
  return null;
}
function TitleCam() {
  useFrame(({ camera, clock }) => {
    const portrait = window.innerWidth < window.innerHeight;
    const t = clock.elapsedTime * 0.056;
    camera.position.set(Math.sin(t) * 4, 5.4 + Math.sin(t * .61) * 1.9, 32 + Math.cos(t) * 1.5);
    camera.lookAt(portrait ? 0 : -9, portrait ? 8 : 9.6, 0);
  });
  return null;
}

// A local preview has no feed event or purchase side effects.
function PackingCamera(){
  const saved=useRef<THREE.Camera|null>(null);
  useFrame(({camera})=>{
    const start=hud().packing;
    if(!start){
      if(saved.current){camera.position.copy(saved.current.position);camera.quaternion.copy(saved.current.quaternion);saved.current=null;}
      return;
    }
    saved.current??=camera.clone();
    const t=(performance.now()-start)*.001;
    const portrait=innerWidth<innerHeight;
    const a=-1.29+.088*t, r=portrait?7.4:4.65;
    camera.position.set(Math.sin(a)*r,2.24+.46*Math.cos(t*.69),-32.6+Math.cos(a)*r);
    camera.lookAt(0,1.04,-33+THREE.MathUtils.smoothstep(t,2,6.5)*1.57);
  });
  return null;
}

// Menus are opaque. Pause the canvas without resetting the simulation clock.
function MenuPause(){
  const paused=useHud(s=>s.recovering||!!s.menu&&!s.packing&&s.ready);
  const store=useThree(s=>s.get);
  useLayoutEffect(()=>{
    if(!paused)return;
    const s=store(),elapsed=s.clock.elapsedTime;
    s.set({frameloop:"never"});s.clock.stop();
    return ()=>{
      s.clock.start();s.clock.elapsedTime=elapsed;
      s.set({frameloop:"always"});s.invalidate();
    }
  },[paused,store]);
  return null;
}
/** share of the build time, part by part, in the order below */
const COST=[2,6,20,4,1,4,9,2,2,10,8,10,2,4,6,2,5,6,5];
export default function Game() {
  const [epoch,setEpoch]=useState(0);
  const restart=useCallback(()=>{
    keepPlace();
    setHud({recovering:false,ready:false,veil:true});
    void revive().then(()=>setEpoch(n=>n+1));
  },[]);
  /** the renderer whose files are unpacked, and whose town is standing */
  const [open,setOpen]=useState(-1),[built,setBuilt]=useState(-1);
  useLayoutEffect(()=>{keepPlace();if(boot.done)setHud({veil:true});return ()=>setHud({recovering:false,ready:false,veil:false})},[]);
  const low = useStore((s) => s.lowGfx);
  const ultra = useStore((s) => s.ultra);
  const [size, resize] = useState(() => [innerWidth,innerHeight]);
  useEffect(() => {
    const onResize = () => resize([innerWidth,innerHeight]);
    window.addEventListener("resize",onResize);
    window.visualViewport?.addEventListener("resize",onResize);
    return () => {
      window.removeEventListener("resize",onResize);
      window.visualViewport?.removeEventListener("resize",onResize);
    };
  }, []);
  const cap = Math.min(3840/Math.max(...size), Math.sqrt(8294400/(size[0]*size[1])));
  const [scale,setScale]=useState(1);
  /** 2 street reflections and occlusion, 1 occlusion, 0 neither */
  const [extras,setExtras]=useState(lean?0:2);
  const ease=useCallback(()=>setExtras(n=>Math.max(0,n-1)),[]);
  useEffect(()=>{setScale(1);setExtras(lean?0:2)},[low,ultra]);
  useEffect(()=>{live.constrained=low||(!ultra&&scale<.91)},[low,ultra,scale]);
  const budget=Math.sqrt((low?1048576:lean?2200000:3700000)/(size[0]*size[1]));
  const widePhone=matchMedia("(pointer: coarse)").matches&&size[0]>size[1]&&size[1]<=600;
  const density=lean?(low?1.5:widePhone?2.25:2):(low?1:2);
  const dpr=Math.min(cap,ultra?2.5:Math.min(budget,density,devicePixelRatio)*scale);
  const started = useHud((s) => s.started);
  const char = useHud((s) => s.char) as CastName;
  const watching = useDirectorOn();
  const inside=useHud(s=>s.inside),packing=useHud(s=>!!s.packing);
  useEffect(()=>{if(watching&&inside){setHud({inside:false});live.warp=null}},[watching,inside]);
  const outdoors=!inside||packing||watching;
  const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => { const c = wrap.current?.querySelector("canvas"); if (c) return bindInput(c); }, [started,epoch]);
  return (
    <>
      <div className="stage" ref={wrap}>
        <Canvas key={epoch} dpr={dpr} shadows={low ? false : "percentage"} gl={createRenderer}
          camera={{ position: [20, 30, 90], fov: 50, near: 0.1, far: 900 }}
          onCreated={({ gl, scene }) => { gl.toneMapping = THREE.ACESFilmicToneMapping; gl.toneMappingExposure = 1; Object.assign(window, { __gl: gl, __scene: scene }); }}>
          <Hold/>
          <MenuPause/>
          <ContextGuard restart={restart}/>
          <Suspense fallback={null}>
            <Physics gravity={[0, -22, 0]} timeStep="vary">
              <Unpack open={()=>setOpen(epoch)}/>
              {open===epoch&&<Build cost={COST} built={()=>setBuilt(epoch)}>
                <Atmos low={low} />
                {townParts(low).map((part,i)=><group key={i} visible={outdoors}>{part}</group>)}
                <group visible={outdoors}><Garlands /><TradingPost /></group>
                <group visible={outdoors}><RailSquare /><ExchangeStar /></group>
                <group visible={outdoors}><Districts low={low} /></group>
                <group visible={outdoors}>{!low && <Market />}</group>
                <group visible={outdoors}><Landmarks /></group>
                <group visible={outdoors}><Npcs /></group>
                <group visible={outdoors}>{!low&&<ColdAir/>}{!low&&<LampAir/>}<Furnace /></group>
                <group visible={outdoors}><Events /></group>
                <group visible={outdoors}><MiniGames /><Activities/></group>
                <>
                  {inside&&<ExchangeHall active={!packing&&!watching}/>}
                  {/* The player stands ready behind the title, so Play has nothing left to load. */}
                  {started&&watching?<DirectorCam />:<Player char={char} waiting={!started}/>}
                  {!started&&<TitleCam/>}
                  <Deliveries/>
                  <PackingCamera />
                  <LocalLights />
                </>
              </Build>}
              <Warm built={built===epoch} direct={low}/>
              {!ultra&&!(import.meta.env.DEV&&location.search.includes("shoot"))&&<Resolution scale={scale} change={setScale} extras={extras} ease={ease}/>}
            </Physics>
            {import.meta.env.DEV&&location.search.includes("shoot")&&<FilmCam/>}
            {!low&&(ultra||extras>1)&&<Mirror/>}
            {!low && (
              <EffectComposer multisampling={lean?4:0}>
                {!ultra&&extras<1?<></>:<N8AO halfRes={!ultra} quality={ultra?"medium":"performance"} aoRadius={1.35} distanceFalloff={1.1} intensity={2.1} color="#020203" depthAwareUpsampling />}
                <Bloom intensity={0.5} luminanceThreshold={1} luminanceSmoothing={0.3} radius={0.74} mipmapBlur />
                <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
                {/* Phone GPUs resolve four samples on the tile, faster and cleaner than a filter pass. */}
                {lean?<></>:<SMAA />}
                <Finish sharp={ultra?.11:.16} />
              </EffectComposer>
            )}
          </Suspense>
        </Canvas>
      </div>
      <Veil/>
      <GameHud />
    </>
  );
}
