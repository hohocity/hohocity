// A character on screen: one of the cast, with an animation mixer that crossfades between named clips.
import { useFrame } from "@react-three/fiber";
import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from "react";
import * as THREE from "three";
import {live} from "./state";
import {mouths} from "./ColdAir";
import { distanceModel, useAnims, useCharacter, type CastName } from "./assets";

// a soft contact shadow under every character (the town's light is baked, so characters carry their own shadow)
const blobGeo = new THREE.CircleGeometry(0.55, 24);
const blobMat = (() => {
  const c = document.createElement("canvas"); c.width = c.height = 64;
  const g = c.getContext("2d")!; const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, "rgba(10,14,24,0.55)"); r.addColorStop(0.6, "rgba(10,14,24,0.22)"); r.addColorStop(1, "rgba(10,14,24,0)");
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  return new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
})();

export type ActorApi = { play: (clip: string, fade?: number, once?: boolean, speed?: number) => void; root: THREE.Group; current: () => string; phase:()=>number };

export const Actor = forwardRef<ActorApi, { name: CastName; initial?: string; scale?: number; coat?:string; phase?:number; look?:{current:number}; pose?: (root:THREE.Group)=>void }>(function Actor({ name, initial = "Idle_Loop", scale = 1, pose, coat,phase=0,look }, ref) {
  const model = useCharacter(name,coat);
  const neck=useMemo(()=>model.getObjectByName("neck_01"),[model]);
  const rest=useMemo(()=>new THREE.Quaternion(),[]);
  const twisted=useRef(false);
  const clips = useAnims();
  const group = useRef<THREE.Group>(null!);
  useEffect(()=>{
    const head=model.getObjectByName("Head");if(!head)return;
    head.userData.actor=group.current;
    mouths.add(head);
    return ()=>{mouths.delete(head);delete head.userData.actor;};
  },[model]);
  const mixer = useMemo(() => new THREE.AnimationMixer(model), [model]);
  const state = useRef<{ name: string; action: THREE.AnimationAction | null }>({ name: "", action: null });
  const api = useMemo<ActorApi>(() => ({
    root: group.current,
    current: () => state.current.name,
    phase:()=>{const a=state.current.action;return a?a.time/a.getClip().duration:0;},
    play(clip, fade = 0.22, once = false, speed = 1) {
      if (state.current.name === clip && !once) { if (state.current.action) state.current.action.timeScale = speed; return; }
      const c = clips[clip]; if (!c) return;
      const a = mixer.clipAction(c);
      a.reset();
      if(!once&&phase)a.time=c.duration*phase;
      a.timeScale = speed;
      a.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
      a.clampWhenFinished = once;
      a.enabled = true;
      a.setEffectiveWeight(1);
      if (state.current.action && state.current.action !== a) a.crossFadeFrom(state.current.action, fade, false);
      a.play();
      state.current = { name: clip, action: a };
    },
  }), [clips, mixer,phase]);
  useImperativeHandle(ref, () => ({ ...api, root: group.current }), [api]);
  useEffect(() => { api.play(initial, 0); return () => { mixer.stopAllAction(); state.current = { name: "", action: null }; }; }, [api, initial, mixer]);
  const wp = useMemo(() => new THREE.Vector3(), []);
  const clip=useMemo(()=>new THREE.Vector3(),[]);
  const lod=useMemo(()=>{
    const mesh=model.getObjectByProperty("isSkinnedMesh",true) as THREE.SkinnedMesh|undefined;
    return mesh && {mesh,full:mesh.geometry,far:false};
  },[model]);
  // Skip the entire bone traversal when culled. Setting visible alone only
  // skips drawing, and matrixWorldAutoUpdate alone still visits descendants.
  useEffect(()=>{
    const update=model.updateMatrixWorld;
    model.updateMatrixWorld=function(force){if(group.current?.visible)update.call(this,force)};
    return ()=>{model.updateMatrixWorld=update};
  },[model]);
  const frame = useRef(0),elapsed=useRef(0);
  useFrame(({ camera }, dt) => {
    const g = group.current; if (!g) return;
    g.getWorldPosition(wp);
    // The film camera is not the player's, so everyone stays on set. Never in the site.
    const d = import.meta.env.DEV&&location.search.includes("shoot")?6:wp.distanceTo(camera.position);
    // Animated skeleton bounds lag the current pose. Test a padded capsule
    // around the root instead, retaining nearby off-screen shadow casters.
    let vis=d<(live.constrained?49:72);
    if(look&&Math.hypot(wp.x-camera.position.x,wp.z-camera.position.z)<.57&&camera.position.y>wp.y-.1&&camera.position.y<wp.y+2.1)vis=false;
    if(vis && d>8 && (!pose||look)){
      wp.y+=.94;
      clip.copy(wp).project(camera);
      const pad=5/d;
      vis=clip.z<1 && clip.z>0 && Math.abs(clip.x)<1+pad*camera.projectionMatrix.elements[0] && Math.abs(clip.y)<1+pad;
    }
    if (g.visible !== vis) g.visible = vis;
    if (!vis) return;
    if(lod){
      lod.far=d>(live.constrained?(lod.far?8:11):(lod.far?14:17));
      lod.mesh.geometry=lod.far?distanceModel(name,lod.full):lod.full;
      lod.mesh.castShadow=d<(live.constrained?10:19);
    }
    // far actors animate at a lower rate; shadows only up close
    if(neck&&twisted.current){neck.quaternion.copy(rest);twisted.current=false;}
    frame.current++;
    const step = live.constrained?(d>28?3:d>17?2:1):d > 38 ? 3 : d>24 ? 2 : 1;
    elapsed.current+=dt;
    if (frame.current % step === 0) {
      // Integrate actual frame intervals, including the transition between
      // close and distant animation rates while panning down a street.
      mixer.update(Math.min(elapsed.current,.18));
      elapsed.current=0;
    }
    if(neck&&look&&d<22){
      rest.copy(neck.quaternion);
      neck.rotateY(look.current);
      twisted.current=true;
    }
    pose?.(g);
  });
  return <group ref={group} scale={scale}><primitive object={model} /><mesh geometry={blobGeo} material={blobMat} position={[0, 0.04, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={1} /></group>;
});
