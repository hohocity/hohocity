import {discard,streamTexture} from "./textureStream";
import {LightCue} from "./LocalLights";
// The town, v3: one baked GLB from Blender (blender/town3.py) drawn with lightmaps, the physics from the same
// layout file (a heightfield plus a box per building, stall, fence and tree), the forest ring instanced, and the
// moving set pieces (Ferris wheel, carousel, steam train, the arbitrage scale, the bell, the sack in the shop).
import { useGLTF } from "./gltf";
import { useFrame } from "@react-three/fiber";
import { CylinderCollider, CuboidCollider, HeightfieldCollider, RigidBody } from "@react-three/rapier";
import {townModel} from "./townCache";
import { use, useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { get } from "../data";
import { bakedMaterial, bakedU, type Bake } from "./baked";
import { woodland } from "./Fir";
import { clock } from "./sky";
import { live, setHud } from "./state";
import { input } from "./input";
import { Actor } from "./Actor";
import {passengerCar,plaque} from "./RailSquare";
import {outings} from "./outings";
import { Paddock } from "./Reindeer";
import { ANCHOR, OLD_FIRS, TRUNKS, COLLIDERS, LAMPS3, LAYOUT, PINES, height } from "./world";

import lmJson from "../../public/game/town/lightmaps.json";
const LM_META = lmJson as Record<string, number>;

function lmTex(url: string) {
  const t = streamTexture(url,false);
  t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.channel = 1;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4;
  return t;
}

/** drives the shared baked uniforms from the day clock and the live chain state */
export const fx = { fire: 2, roarUntil: 0, roar: 0, bell: 0, scale: 0, cave: 1, ferris: 0.08 };
function BakedClock() {
  useFrame(() => {
    const golden = Math.exp(-Math.abs(clock.sun.y - 0.06) * 6);
    bakedU.uK.value = 1 - THREE.MathUtils.smoothstep(clock.day, 0.0, 0.85);
    bakedU.uTint.value.setRGB(1, 1, 1).lerp(new THREE.Color(1.15, 0.78, 0.55), golden * 0.7).multiplyScalar(0.55 + 0.45 * clock.day);
    bakedU.uGlow.value = THREE.MathUtils.smoothstep(clock.night, 0.05, 0.5);
    bakedU.uDay.value = clock.day;
    const roar = performance.now() < fx.roarUntil ? fx.roar : 0;
    fx.fire += (2 + roar - fx.fire) * (roar ? .32 : .09);
    bakedU.uFire.value = fx.fire * (0.85 + Math.random() * 0.15);
    bakedU.uCave.value = fx.cave;
  });
  return null;
}

// Replace only the octagonal pavilion roof and the old conical firs.
// Each triangle of a fir tier shares a point on the stem axis. Match
// those vertices after GLB quantisation. Leave the lightmaps untouched.
function trimBake(m:THREE.Mesh,name:string){
  const fir=/^M_(green|snow)$/.test(name);
  const canopy=/^M_(gold|red|bulb|bulb_r)$/.test(name);
  const geo=m.geometry,index=geo.index;
  if((!fir&&!canopy)||!index)return;
  const p=geo.attributes.position,v=new THREE.Vector3();
  const cut=new Uint8Array(p.count);
  for(let i=0;i<p.count;i++){
    v.fromBufferAttribute(p,i).applyMatrix4(m.matrixWorld);
    if(canopy){
      if(v.y>2.48&&Math.abs(v.x)<5.47&&Math.abs(v.z-46)<5.47)cut[i]=1;
    }else if(v.y>.32){
      for(const tree of OLD_FIRS){
        const [x,y,z]=tree.c;
        if(Math.abs(x-v.x)<.016&&Math.abs(z-v.z)<.016&&v.y>y-2.57){cut[i]=1;break;}
      }
    }
  }
  const idx=index.array, keep:number[]=[];
  for(let i=0;i<idx.length;i+=3){
    if(!(cut[idx[i]]||cut[idx[i+1]]||cut[idx[i+2]]))keep.push(idx[i],idx[i+1],idx[i+2]);
  }
  if(keep.length===idx.length)return;
  const filtered=new THREE.BufferGeometry();
  for(const [key,attr] of Object.entries(geo.attributes))filtered.setAttribute(key,attr);
  filtered.setIndex(keep);m.geometry=filtered;
}

// Preserve the bake and every triangle. Large material batches used to
// span the entire valley, defeating frustum culling from street level.
function partition(root:THREE.Group){
  const large:THREE.Mesh[]=[];
  root.traverse(o=>{
    if(o instanceof THREE.Mesh && !o.children.length && !Array.isArray(o.material)
      && !o.material.transparent && (o.geometry.index?.count??0)>105000)large.push(o);
  });
  const v=new THREE.Vector3();
  for(const mesh of large){
    const g=mesh.geometry,p=g.attributes.position,idx=g.index!.array;
    const cells=new Map<number,number[]>();
    for(let i=0;i<idx.length;i+=3){
      v.fromBufferAttribute(p,idx[i]).applyMatrix4(mesh.matrixWorld);
      const id=(v.x<0?0:1)+(v.z<-18?0:v.z>18?4:2);
      let list=cells.get(id);
      if(!list)cells.set(id,list=[]);
      list.push(idx[i],idx[i+1],idx[i+2]);
    }
    if(cells.size<2)continue;
    for(const indices of cells.values()){
      const part=new THREE.BufferGeometry();
      for(const k in g.attributes)part.setAttribute(k,g.attributes[k]);
      part.setIndex(indices);
      // BufferGeometry.computeBoundingSphere would include unused vertices.
      const bounds=new THREE.Box3();
      for(const i of indices)bounds.expandByPoint(v.fromBufferAttribute(p,i));
      part.boundingSphere=bounds.getBoundingSphere(new THREE.Sphere());
      const child=new THREE.Mesh(part,mesh.material);
      child.matrix.copy(mesh.matrix);child.matrixAutoUpdate=false;
      mesh.parent!.add(child);
    }
    mesh.removeFromParent();
  }
}
function BakedTown({low}:{low:boolean}) {
  const g = useGLTF(use(townModel()));
  const scene = useMemo(() => {
    // Preserve the loader cache through React Strict Mode's second render.
    const root = g.scene.clone(true);
    root.updateMatrixWorld(true);
    const maps: Record<string, { day: THREE.Texture; night: THREE.Texture }> = {};
    const cache = new Map<string, THREE.Material>();
    const receivers:THREE.Mesh[] = [];
    const shadow = new THREE.ShadowMaterial({opacity:.49, color:0x091126,depthWrite:false,
      polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      // the Blender object name is on the mesh or its parent group (one primitive per material)
      const grp = [m.name, m.parent?.name ?? ""].join(" ");
      const group = /deco/.test(grp) ? "deco" : /ground/.test(grp) ? "ground" : "core";
      let bake: Bake;
      if (group === "deco") bake = { kind: "vc", sd: LM_META.deco_day ?? 1, sn: LM_META.deco_night ?? 1 };
      else {
        maps[group] ??= { day: lmTex(`/game/town/lm_${group}_day.webp`), night: lmTex(`/game/town/lm_${group}_night.webp`) };
        bake = { kind: "lm", day: maps[group].day, night: maps[group].night, sd: LM_META[`${group}_day`] ?? 1, sn: LM_META[`${group}_night`] ?? 1 };
      }
      const srcs = Array.isArray(m.material) ? m.material : [m.material];
      const out = srcs.map((s) => {
        const k = group + ":" + (s as THREE.Material).uuid;
        let mm = cache.get(k);
        if (!mm) { mm = bakedMaterial(s as THREE.MeshStandardMaterial, bake); cache.set(k, mm); discard((s as THREE.MeshStandardMaterial).roughnessMap); discard((s as THREE.MeshStandardMaterial).aoMap); }
        return mm;
      });
      m.material = Array.isArray(m.material) ? out : out[0];
      if(group!=='ground')trimBake(m,out[0].name);
      m.castShadow = false; m.receiveShadow = group === "ground";
      if(group === "ground" && /^M_(snow|path)/.test(out[0].name)) receivers.push(m);
      m.matrixAutoUpdate = false; m.updateMatrix();
    });
    // A shadow-only pass lets moving characters and the tree cast onto the bake.
    for (const mesh of receivers) {
      const overlay=new THREE.Mesh(mesh.geometry,shadow);
      overlay.receiveShadow=true; overlay.name="ShadowReceiver";
      mesh.add(overlay);
    }
    partition(root);
    return root;
  }, [g]);
  useEffect(()=>{scene.traverse(o=>{if(o.name==="ShadowReceiver")o.visible=!low;});},[low,scene]);
  return <primitive object={scene} />;
}

/** the ground and every solid thing in the town, from the layout */
function Colliders() {
  const { n, size, h } = LAYOUT.heights;
  return (
    <RigidBody type="fixed" colliders={false}>
      <HeightfieldCollider args={[n, n, h, { x: size, y: 1, z: size }]} />
      {COLLIDERS.map((c, i) => (
        <CuboidCollider key={i} args={c.half as [number, number, number]} position={c.c as [number, number, number]} rotation={[0, c.yaw, 0]} />
      ))}
      {TRUNKS.map(({x,y,z,s},i)=><CylinderCollider key={"fir"+i}
        position={[x,y+2.25*s,z]} args={[2.55*s,Math.max(.19,.29*s)]}/>)}
      {/* the rim of the world: the forest is thick, you can't walk out */}
      {Array.from({ length: 24 }, (_, k) => {
        const a = (k / 24) * Math.PI * 2, r = 84;
        return <CuboidCollider key={"rim" + k} args={[12, 20, 1]} position={[Math.cos(a) * r, height(Math.cos(a) * r, Math.sin(a) * r) + 10, Math.sin(a) * r]} rotation={[0, -a + Math.PI / 2, 0]} />;
      })}
    </RigidBody>
  );
}

/** the forest ring: the same snow-laden fir the town is planted with, instanced */
function Forest({low}:{low:boolean}) {
  const p = useGLTF("/game/town/props.glb");
  const meshes = useMemo(() => {
    if(!low)return woodland(PINES);
    const pine = p.scene.getObjectByName("prop_pine");
    if (!pine) return [];
    pine.updateMatrixWorld(true);
    const out: THREE.InstancedMesh[] = [];
    const mats = PINES.map((q) => new THREE.Matrix4().compose(new THREE.Vector3(q.x, q.y, q.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), q.x * 7.13 + q.z), new THREE.Vector3(q.s, q.s, q.s)));
    pine.traverse((o) => {
      const m = o as THREE.Mesh; if (!m.isMesh) return;
      const src = m.material as THREE.MeshStandardMaterial;
      const mat = new THREE.MeshLambertMaterial({ color: src.name === "M_green" ? 0x19352d : src.color });
      const im = new THREE.InstancedMesh(m.geometry, mat, mats.length);
      mats.forEach((M, i) => im.setMatrixAt(i, M.clone().multiply(m.matrixWorld)));
      im.computeBoundingSphere();
      out.push(im);
    });
    return out;
  }, [p,low]);
  return <>{meshes.map((m, i) => <primitive key={i} object={m} />)}</>;
}

/** realtime light only for the characters and props: a few lamp lights hop to the lamps nearest the player at night */
function LampLights() {
  const POOL = 4;
  const heads = useMemo(() => LAMPS3.map((l) => new THREE.Vector3(l[0], l[1] - 0.3, l[2])), []);
  const lights = useRef<(THREE.PointLight | null)[]>([]);
  const last=useMemo(()=>new THREE.Vector3(900,0,0),[]);
  const sorted=useMemo(()=>heads.slice(),[heads]);
  useFrame(() => {
    const on = THREE.MathUtils.smoothstep(clock.night, 0.15, 0.6);
    const p = live.player;
    if(p.distanceToSquared(last)>1){
      last.copy(p);
      sorted.sort((a,b)=>a.distanceToSquared(p)-b.distanceToSquared(p));
    }
    lights.current.forEach((l,i)=>{if(l){l.position.copy(sorted[i]);l.intensity=on*16;}});
  });
  return <>{Array.from({ length: POOL }, (_, k) => <LightCue key={k} ref={(l) => { lights.current[k] = l; }} color={0xffb46a} distance={12} decay={1.6} intensity={0} />)}</>;
}

// ------------------------------------------------------------------ moving set pieces (props.glb)
export function useProp(name: string) {
  const p = useGLTF("/game/town/props.glb");
  return useMemo(() => {
    const o = p.scene.getObjectByName("prop_" + name);
    if (!o) return new THREE.Group();
    // Meshopt stores the quantized geometry's origin and extent on the
    // glTF node. Animate a clean parent without destroying that transform.
    const c = new THREE.Group();
    c.add(o.clone(true));
    c.traverse((x) => {
      const m = x as THREE.Mesh;
      if (m.isMesh) {
        m.castShadow = m.receiveShadow = true;
        const src = m.material as THREE.MeshStandardMaterial;
        if (src.emissive && src.emissive.getHex() !== 0) {
          const k = src.name.startsWith("M_win") || src.name.startsWith("M_bulb");
          const mat = new THREE.MeshBasicMaterial({ color: src.emissive.clone().multiplyScalar(k ? 2.2 : 1.5), toneMapped: true });
          mat.userData.glowBase = mat.color.clone();
          m.material = mat;
        }
      }
    });
    return c;
  }, [p, name]);
}
const glowMats = new Set<THREE.MeshBasicMaterial>();
function trackGlow(o: THREE.Object3D) {
  o.traverse((x) => { const m = (x as THREE.Mesh).material as THREE.MeshBasicMaterial; if (m?.userData?.glowBase) glowMats.add(m); });
}
function GlowDriver() {
  useFrame(() => { const k = 0.25 + bakedU.uGlow.value * 0.75; glowMats.forEach((m) => m.color.copy(m.userData.glowBase).multiplyScalar(k)); });
  return null;
}

/** Ferris wheel: turns faster with the basket's 24 h volume; its 12 gondolas stay level */
function Ferris() {
  const a = ANCHOR("ferris");
  const rotor = useProp("ferris_rotor");
  const gondolaSrc = useMemo(passengerCar,[]);
  const gondolas = useMemo(() => Array.from({ length: 12 }, () => gondolaSrc.clone(true)), [gondolaSrc]);
  const spin = useRef<THREE.Group>(null);
  useEffect(() => { trackGlow(rotor); }, [rotor]);
  useFrame((_, dt) => {
    const vol = get().state?.ambient.vol24Usd ?? 50000;
    const want = outings.id==='wheel'?.21:0.05 + Math.min(0.25, vol / 1.2e6);
    fx.ferris += (want - fx.ferris) * Math.min(1, dt * 0.5);
    if (spin.current) spin.current.rotation.x += fx.ferris * dt;
    const r = spin.current?.rotation.x ?? 0;
    gondolas.forEach((g, i) => {
      const t = (i / 12) * Math.PI * 2 + r;
      g.position.set(0, Math.sin(t) * 5.0 * -1, Math.cos(t) * 5.0);
      // Give each passenger real clearance below the canopy.
      const p=outings.wheel[i].p;
      p[0]=a.p[0]+g.position.z*Math.sin(a.yaw??0);
      p[1]=a.p[1]+g.position.y-1.04;
      p[2]=a.p[2]+g.position.z*Math.cos(a.yaw??0);
    });
  });
  if (!a) return null;
  // the rotor's axle runs along Blender x == three x; the frame was built rotated by the anchor's yaw
  return (
    <group position={a.p} rotation={[0, a.yaw ?? 0, 0]}>
      <group ref={spin}><primitive object={rotor} /></group>
      {gondolas.map((g, i) => <primitive key={i} object={g} />)}
    </group>
  );
}

/** The carousel speeds up when the basket trades. */
function Carousel() {
  const a = ANCHOR("carousel");
  const top = useProp("carousel_top");
  const ref = useRef<THREE.Group>(null);
  const seats=useRef<THREE.Group[]>([]);
  const center=useRef<THREE.Group>(null!);
  const tmp=useMemo(()=>new THREE.Vector3(),[]);
  const placeRider=useMemo(()=>{
    const local=new THREE.Vector3();
    let hip:THREE.Object3D|undefined;
    return (root:THREE.Group)=>{
      hip??=root.getObjectByName("pelvis");
      if(!hip||!root.parent)return;
      root.parent.worldToLocal(hip.getWorldPosition(local));
      root.position.x-=local.x;
      root.position.y+=.115-local.y;
      root.position.z+=.08-local.z;
    };
  },[]);
  useEffect(() => { trackGlow(top); }, [top]);
  useFrame((_, dt) => {
    const t = get().state?.ambient.traders1h ?? 1;
    if (!ref.current || !center.current)return;
    ref.current.rotation.y += (t > 0 ? 0.35 : 0.21) * Math.min(dt,.066);
    center.current.rotation.y=ref.current.rotation.y;
    seats.current.forEach((seat,i)=>{
      if(!seat)return;
      const r=center.current.rotation.y+(i+.5)*Math.PI/4;
      seat.position.y=.69+.105*Math.sin(r*4);
      seat.getWorldPosition(tmp).toArray(live.carousel[i].p);
      live.carousel[i].yaw=r+Math.PI/2;
    });
  });
  if (!a) return null;
  return <>
    <group ref={ref} position={a.p}><primitive object={top}/></group>
    <group ref={center} position={a.p}>
      {live.carousel.map((_,i)=><group key={i} rotation-y={(i+.5)*Math.PI/4}>
        <group ref={s=>{if(s)seats.current[i]=s;}} position={[0,.69,2.9]} rotation-y={Math.PI/2}>
          <mesh position={[0,-.45,0]}><cylinderGeometry args={[.092,.135,.72,12]}/><meshStandardMaterial color="#96652e" metalness={.54}/></mesh>
          <mesh position={[0,-.095,0]}><boxGeometry args={[.89,.17,.92]}/><meshStandardMaterial color={i%2?"#195346":"#84232a"}/></mesh>
          <mesh position={[0,.22,-.4]}><boxGeometry args={[.88,.64,.11]}/><meshStandardMaterial color="#432315"/></mesh>
          <mesh position={[0,.55,-.4]}><boxGeometry args={[.94,.075,.15]}/><meshStandardMaterial color="#c99549" metalness={.64}/></mesh>
          {i===3&&<Actor name="kid" initial="Sitting_Idle_Loop" pose={placeRider}/>}
        </group>
      </group>)}
    </group>
  </>;
}

import {CityRail} from "./CityRail";

/** the arbitrage scale: tips toward the SACK pool's premium (left = discount, right = premium) */
function Scale() {
  const a = ANCHOR("scale_pivot");
  const beam = useProp("scale_beam");
  const panSrc = useProp("scale_pan");
  const pans = useMemo(() => [panSrc.clone(true), panSrc.clone(true)], [panSrc]);
  const b = useRef<THREE.Group>(null);
  useFrame((_, dt) => {
    const prem = get().state?.sack?.pool?.premiumBps ?? 0;
    fx.scale += (Math.max(-0.3, Math.min(0.3, (prem / 1000) * 0.3)) - fx.scale) * Math.min(1, dt * 0.6);
    if (b.current) b.current.rotation.z = fx.scale;
    pans[0].position.set(-Math.cos(fx.scale) * 2.4, -Math.sin(fx.scale) * 2.4, 0);
    pans[1].position.set(Math.cos(fx.scale) * 2.4, Math.sin(fx.scale) * 2.4, 0);
  });
  if (!a) return null;
  return (
    <group position={a.p} rotation={[0, a.yaw ?? 0, 0]}>
      <group ref={b}><primitive object={beam} /></group>
      <primitive object={pans[0]} /><primitive object={pans[1]} />
    </group>
  );
}

/** the bell in the tower: rings on every MONTRA buyback */
function Bell() {
  const a = ANCHOR("bell");
  const bell = useProp("bell");
  const ref = useRef<THREE.Group>(null);
  useFrame((st, dt) => { fx.bell *= Math.pow(0.4, dt); if (ref.current) ref.current.rotation.x = Math.sin(st.clock.elapsedTime * 5) * 0.55 * fx.bell; });
  if (!a) return null;
  return <group position={[a.p[0], a.p[1] + 1.2, a.p[2]]}><group ref={ref}><primitive object={bell} /></group></group>;
}

/** the Sack on the shop's counter, slowly turning */
function ShopSack() {
  const a = ANCHOR("sack");
  const {scene:sack} = useGLTF("/game/velvet-sack.glb");
  const ref = useRef<THREE.Group>(null);
  const halo=useRef<THREE.Group>(null!);
  const title=useMemo(()=>plaque("S A N T A ’ S    S A C K",3.96,.56,true),[]);
  useFrame(({clock}) => {
    const t=clock.elapsedTime;
    if(ref.current){ref.current.rotation.y=Math.PI+.33*Math.sin(t*.64);ref.current.position.y=.08+.07*Math.sin(t*1.7)}
    if(halo.current)halo.current.rotation.z=t*.18;
  });
  useEffect(() => {
    const s = ANCHOR("shop"); if (!s) return;
    live.interactables.set("shop", { pos: new THREE.Vector3(s.p[0], s.p[1] + 1, s.p[2]), r: 4.2, label: "Trade at Santa’s Sack pavilion", act: () => { setHud({ menu: "shop", stall:null }); input.enabled = false; document.exitPointerLock?.(); } });
    return () => { live.interactables.delete("shop"); };
  }, []);
  if (!a) return null;
  return <group position={a.p}>
    <primitive object={title} rotation-y={Math.PI} position={[0,2.23,-5.02]}/>
    <group ref={halo} position={[0,1.05,1.05]}>
      <mesh><torusGeometry args={[1.58,.022,5,64]}/><meshBasicMaterial color={[4,2.18,.59]}/></mesh>
      <mesh><torusGeometry args={[1.69,.011,4,64]}/><meshBasicMaterial color={[2.1,1.24,.42]}/></mesh>
      {Array.from({length:6},(_,i)=><mesh key={i} position={[1.64*Math.sin(i*1.0472),1.64*Math.cos(i*1.0472),0]}><octahedronGeometry args={[.13]}/><meshBasicMaterial color={[3,2.36,.98]}/></mesh>)}
    </group>
    <group ref={ref}><primitive object={sack} scale={1.18} /><LightCue position={[0,1.32,1.66]} color="#ffd4a2" distance={5} intensity={6}/></group></group>;
}

/** sleds waiting at the foot of the hill, targets in the arena */
function Sleds() {
  const a = ANCHOR("sled_end");
  const src = useProp("sled");
  const sleds = useMemo(() => [0, 1, 2].map(() => src.clone(true)), [src]);
  if (!a) return null;
  return <>{sleds.map((s, i) => <primitive key={i} object={s} position={[a.p[0] - 2 + i * 1.2, height(a.p[0] - 2 + i * 1.2, a.p[2] + 3.2) + 0.02, a.p[2] + 3.2]} rotation={[0, 0.2 * i, 0]} />)}</>;
}

/** the town in pieces, so the page can breathe while it goes up */
export function townParts(low:boolean){
  return [<><BakedClock/><GlowDriver/><Colliders/></>,<BakedTown low={low}/>,<Forest low={low}/>,
    <><LampLights/><Ferris/></>,<><Carousel/><Scale/><Bell/></>,<CityRail/>,<><ShopSack/><Sleds/></>,<Paddock/>];
}
