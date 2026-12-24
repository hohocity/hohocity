import {director} from "./director";
import {LightCue} from "./LocalLights";
// The player: a kinematic capsule driven by Rapier's character controller (slopes, steps, snapping to the ground),
// a third-person camera that orbits with the mouse and pulls in when a wall is behind you, and snowballs (real
// dynamic bodies). Animations: idle / walk / jog / sprint / jump / throw / carry / open.
import { useFrame, useThree } from "@react-three/fiber";
import { BallCollider, CapsuleCollider, RigidBody, useRapier, type RapierRigidBody } from "@react-three/rapier";
import { useEffect, useRef, useState, useMemo } from "react";
import * as THREE from "three";
import { Actor, type ActorApi } from "./Actor";
import type { CastName } from "./assets";
import { input, take } from "./input";
import { look } from "./look";
import { hud, live, setHud } from "./state";
import gait from "./gait.json";
import {outings as trip,endTour,useTour} from "./outings";
import { Footfalls } from "./Footfalls";
import { SPAWN, LAYOUT, height } from "./world";
import { sfx } from "./audio";
import { sled, stepSled } from "./MiniGames";

const WALK = 1.43, JOG = 5.2, SPRINT = 8.5, GRAV = -22, JUMP = 8.2;

type Ball = { id: number; pos: THREE.Vector3; vel: THREE.Vector3; born: number };
let bid = 0;

export function Player({ char, waiting=false }: { char: CastName; waiting?:boolean }) {
  const body = useRef<RapierRigidBody>(null);
  const col = useRef<any>(null);
  const actor = useRef<ActorApi>(null);
  const entrance=useRef(innerWidth<innerHeight?.69:.27);
  const yawRef = useRef(Math.PI+entrance.current);
  const vel = useRef(new THREE.Vector3());
  const grounded = useRef(true);
  const busy = useRef(0), release = useRef(0), jumpBuffer = useRef(0), lastGround = useRef(0);
  const seatAngle=useRef(0);
  const seat=useRef<(typeof LAYOUT.benches)[number]|null>(null);
  useEffect(()=>{
    const ride=LAYOUT.anchors.carousel.p;
    live.interactables.set("carousel",{
      pos:new THREE.Vector3(...ride),r:6.25,label:"Ride the carousel",act:()=>{
        const p=live.player;
        const distance=(s:typeof live.carousel[number])=>Math.hypot(p.x-s.p[0],p.z-s.p[2]);
        const nearest=live.carousel.filter((_,i)=>i!==3).sort((a,b)=>distance(a)-distance(b))[0];
        seat.current=nearest;seatAngle.current=nearest.yaw;
        cam.current.yaw=nearest.yaw-Math.PI/2+.42;cam.current.pitch=.115;
        release.current=0;sfx("bell",38);
      }
    });
    LAYOUT.benches.forEach((bench,i)=>{
      live.interactables.set("bench"+i,{pos:new THREE.Vector3(...bench.p),label:"Sit on the bench",r:1.82,act:()=>{
        seat.current=bench;
        cam.current.yaw=bench.yaw+1.04;
        cam.current.pitch=.09;
        release.current=0;
      }});
    });
    return ()=>{live.rail.riding=false;live.interactables.delete("carousel");LAYOUT.benches.forEach((_,i)=>live.interactables.delete("bench"+i));setHudPrompt(null);};
  },[]);
  const handBall = useRef<THREE.Mesh>(null!);
  const first = useRef(true);
  const { world, rapier } = useRapier();
  const { camera } = useThree();
  const cam = useRef({ yaw: entrance.current, pitch: -.148, dist: 4.25, stride:0, reach:4.05, dialogue:0, facing:0, following:false });
  const [reduced] = useState(()=>matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [balls, setBalls] = useState<Ball[]>([]);
  const ctrlRef = useRef<ReturnType<typeof world.createCharacterController> | null>(null);
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    Object.assign(window, { __tp: (x: number, z: number) => body.current?.setTranslation({ x, y: height(x, z) + 1.2, z }, true), __cam: cam.current });
  }, []);
  useEffect(() => {
    const c = world.createCharacterController(0.06);
    c.enableAutostep(0.55, 0.25, true);
    c.enableSnapToGround(0.6);
    c.setMaxSlopeClimbAngle((55 * Math.PI) / 180);
    c.setMinSlopeSlideAngle((60 * Math.PI) / 180);
    c.setApplyImpulsesToDynamicBodies(true);
    ctrlRef.current = c;
    return () => { ctrlRef.current = null; world.removeCharacterController(c); };
  }, [world]);

  const probe=useMemo(()=>new rapier.Ball(.285),[rapier]);
  const rotation=useMemo(()=>new THREE.Quaternion(),[]);
  const chase=useRef({basis:0,active:false,moving:false,axis:0,manualUntil:0});
  const orbit=useRef({id:"",yaw:0,pitch:0});
  const hipAt=useMemo(()=>new THREE.Vector3(),[]);
  useEffect(()=>()=>{live.rideLook=false},[]);
  const rig=useRef(new THREE.Vector3());
  useFrame((_, dtRaw) => {
    if(waiting){actor.current?.root.position.set(0,-50,0);first.current=true;return}
    const glide=look.step(Math.min(dtRaw,1/20));
    if(input.enabled){input.lookX+=glide.x;input.lookY+=glide.y}
    if(director.following){
      const shot=director.shot,now=performance.now();
      if(!shot||now>=shot.until||live.cinematic||hud().menu||trip.id||live.rail.riding||sled.run||live.travel||input.f||input.r||input.jump||input.interact)director.following=false;
      else{
        const angle=(shot.yaw??0)+(now-director.since)*.001*shot.orbit;
        camera.position.copy(shot.target).add(new THREE.Vector3(Math.sin(angle)*shot.dist,shot.height,Math.cos(angle)*shot.dist));
        camera.lookAt(shot.target);input.lookX=input.lookY=0;input.throw=false;first.current=true;
        return;
      }
    }
    if(live.cinematic){actor.current?.root.position.set(0,-50,0);return}
    if(hud().packing)return;
    const dt = Math.min(dtRaw, 1 / 20);
    const b = body.current, c = col.current, a = actor.current, ctrl = ctrlRef.current;
    if (!b || !c || !a || !ctrl) return;
    if(live.travel){
      const goal=live.travel;live.travel=null;
      const space=new rapier.Capsule(.55,.39);
      // Search outwards from the pin, starting on the side facing town.
      arrival:for(let i=0;i<=14;i++){
        for(let k=0;k<(i?16:1);k++){
          const angle=Math.atan2(-goal.x,-goal.z)+k*Math.PI/8;
          const x=goal.x+i*.8*Math.sin(angle),z=goal.z+i*.8*Math.cos(angle);
          if(Math.hypot(x,z)<7.9||Math.hypot(x,z)>75)continue;
          if(world.intersectionWithShape({x,y:height(x,z)+1,z},rotation,space,undefined,undefined,c))continue;
          live.warp={x,z,yaw:i?angle:goal.yaw};
          break arrival;
        }
      }
      if(live.warp){
        trip.guide=null;live.markers.delete("waypoint");
        seat.current=null;busy.current=release.current=jumpBuffer.current=0;
        handBall.current.visible=false;director.following=false;
        setHud({quest:"Arrived near "+goal.name,prompt:null});
      }else setHud({quest:"No clear landing near "+goal.name+". Choose another spot."});
    }
    if(live.warp){
      const {x,z,yaw}=live.warp;live.warp=null;
      const destination={x,y:height(x,z)+.98,z};
      b.setTranslation(destination,true);b.setNextKinematicTranslation(destination);
      chase.current.active=chase.current.moving=false;chase.current.manualUntil=0;
      first.current=true;vel.current.set(0,0,0);yawRef.current=yaw+Math.PI;
      Object.assign(cam.current,{yaw,pitch:trip.id==='lights'?0:-.12,following:false,reach:4,dialogue:0});
      live.player.set(x,destination.y-.9,z);input.interact=false;
    }
    if (!input.enabled || sled.run) {release.current=0;handBall.current.visible=false;}
    const air=trip.id==="flight",wheel=trip.id==="wheel",loop=trip.id==="loop";
    if((loop||wheel)&&take("throw"))trip.exterior=!trip.exterior;
    const mode=air?"flight":wheel?(trip.exterior?"wheel":"gondola"):loop?(trip.exterior?"outside":"coach"):live.rail.riding?"shuttle":"";
    const orbitCam=orbit.current;
    live.rideLook=!!mode;
    if(orbitCam.id!==mode){
      orbitCam.id=mode;orbitCam.yaw=air?-1.09:wheel?(trip.exterior?.24:Math.PI):mode==="outside"?.94:0;
      orbitCam.pitch=air?.28:wheel?(trip.exterior?.07:.24):mode==="outside"?.2:.16;
    }
    if(mode){
      const speed=Math.min(.075,dtRaw)*2;
      orbitCam.yaw-=input.lookX+(input.r+input.stickX)*speed;
      orbitCam.pitch=THREE.MathUtils.clamp(orbitCam.pitch+input.lookY-(input.f-input.stickY)*speed*.66,-.54,1.14);
      input.lookX=input.lookY=0;input.throw=false;
      release.current=0;handBall.current.visible=false;
    }
    if(wheel||air||loop){
      const here=b.translation();
      const [x,y,z]=wheel?trip.wheel[trip.seat].p:trip.ride.toArray();
      if(wheel&&trip.exterior){
        a.root.position.set(x-here.x,y-.49-here.y,z-here.z);
        a.root.rotation.set(0,0,0);a.play("Sitting_Idle_Loop",.22);
        const hip=a.root.getObjectByName("pelvis");
        if(hip){
          hip.getWorldPosition(hipAt);
          a.root.position.x+=x-hipAt.x;a.root.position.y+=y+.14-hipAt.y;a.root.position.z+=z-.12-hipAt.z;
        }
      }else a.root.position.set(0,-100,0);
      live.player.set(x,y,z);live.playerYaw=wheel?0:trip.yaw;
      vel.current.set(0,0,0);
      const yaw=orbitCam.yaw+(air?trip.yaw+Math.PI:loop?trip.yaw:0),pitch=orbitCam.pitch;
      const interior=(loop||wheel)&&!trip.exterior;
      const d=air?7.45:interior?0:wheel?2.15:16.4;
      const r=d*Math.cos(pitch),forward=air?1.65:0;
      const lead=loop&&trip.exterior?3.4:0;
      const tx=x+Math.sin(trip.yaw)*forward+Math.cos(trip.yaw)*lead,ty=y+(air?1.03:wheel?(interior?.79:.49):interior?2.48:1.85),tz=z+Math.cos(trip.yaw)*forward-Math.sin(trip.yaw)*lead;
      camera.position.set(tx+Math.sin(yaw)*r,Math.max(height(tx+Math.sin(yaw)*r,tz+Math.cos(yaw)*r)+.4,ty+d*Math.sin(pitch)),tz+Math.cos(yaw)*r);
      if(interior)camera.rotation.set(-pitch,yaw,0,"YXZ");
      else camera.lookAt(tx,ty,tz);
      live.camYaw=yaw;first.current=true;
      return;
    }
    if(live.rail.riding){
      // The physics capsule stays on the platform. The travelling camera
      // occupies the south observation window until we return to the kiosk.
      const ride=live.rail;
      const disembark=input.enabled&&(input.interact||input.jump||ride.time>=20);
      input.jump=input.interact=input.throw=false;
      input.lookX=input.lookY=0;
      handBall.current.visible=false;
      release.current=0;
      vel.current.set(0,0,0);
      if(!disembark){
        a.play("Idle_Loop");
        live.player.set(ride.x,7.38,-26.44);
        live.playerYaw=0;
        live.camYaw=Math.PI+orbitCam.yaw;
        camera.position.set(ride.x,8.43+(reduced?0:.009*Math.sin(ride.time*12)),-26.44);
        camera.rotation.set(-orbitCam.pitch,live.camYaw+Math.atan2(-ride.x*.29,25.44),0,"YXZ");
        return;
      }
      ride.riding=false;
      first.current=true;
      cam.current.pitch=.045;
      cam.current.yaw=0;
      sfx("bell",56);
    }
    const bench=seat.current;
    if(bench && !sled.run){
      const riding=live.carousel.includes(bench);
      if(riding){
        cam.current.yaw+=bench.yaw-seatAngle.current;
        seatAngle.current=bench.yaw;
      }
      const [x,y,z]=bench.p;
      if(input.enabled && (input.interact || input.jump || input.f || input.r || Math.hypot(input.stickX,input.stickY)>.15)){
        input.jump=input.interact=input.throw=false;
        seat.current=null;
        first.current=true;
        setHudPrompt(null);
        if(riding){const here=b.translation();cam.current.yaw=Math.atan2(here.x-LAYOUT.anchors.carousel.p[0],here.z-LAYOUT.anchors.carousel.p[2]);}
        else cam.current.yaw=bench.yaw+Math.PI;
        busy.current=0;
      }else{
        const p=b.translation();
        const sink=char==="kid"?.32:.47;
        a.root.position.set(x-p.x,y-sink-p.y,z-p.z);
        a.root.rotation.set(0,bench.yaw,0);
        a.play("Sitting_Idle_Loop",.28);
        // Match the pelvis to the seat after each clip blend. Different rigs
        // have different hip heights and fore/aft offsets in the sitting clip.
        const hip=a.root.getObjectByName("pelvis");
        if(hip){
          const actual=hip.getWorldPosition(new THREE.Vector3());
          const desired=new THREE.Vector3(x+.08*Math.sin(bench.yaw),y+(char==="kid"?.115:.152),z+.08*Math.cos(bench.yaw));
          a.root.position.add(desired.sub(actual));
        }
        live.player.set(x,y,z);live.playerYaw=bench.yaw;
        vel.current.set(0,0,0);
        const cc=cam.current;
        cc.yaw-=input.lookX;
        cc.pitch=THREE.MathUtils.clamp(cc.pitch+input.lookY,-.15,.73);
        input.lookX=input.lookY=0;input.throw=false;
        live.camYaw=cc.yaw;
        const radius=3.25*Math.cos(cc.pitch);
        camera.position.set(x+Math.sin(cc.yaw)*radius,y+.88+Math.sin(cc.pitch)*3.25,z+Math.cos(cc.yaw)*radius);
        camera.lookAt(x,y+.55,z);
        return;
      }
    }
    if (sled.run) {
      // on the sled: the hill drives, A/D steers, the camera rides behind
      stepSled(dt, input.enabled ? input.r + input.stickX : 0);
      const r = sled.run; if (!r) return;
      b.setNextKinematicTranslation({ x: r.pos.x, y: r.pos.y + 0.9, z: r.pos.z });
      live.player.copy(r.pos);
      const yaw = Math.atan2(r.vel.x, r.vel.z*.4);
      yawRef.current = yaw; live.playerYaw = yaw;
      a.root.position.set(0, char==="kid"?-.9:-1.03, 0); a.root.rotation.set(0,yaw,0);
      a.root.rotateZ(-r.vel.z*.028);
      cam.current.yaw = -Math.PI/2;
      live.camYaw=cam.current.yaw;
      input.lookX=input.lookY=0;
      a.play("Sitting_Idle_Loop", 0.2);
      const back = new THREE.Vector3(-1, 0, -r.vel.z*.022).normalize();
      const want = r.pos.clone().addScaledVector(back, 5).add(new THREE.Vector3(0, 2.4, 0));
      want.y=Math.max(want.y,height(want.x,want.z)+1.35);
      camera.position.lerp(want, camera.position.distanceToSquared(want)>25?1:1-Math.exp(-dt*12));
      camera.lookAt(r.pos.x - back.x * 6, r.pos.y - .8, r.pos.z - back.z * 6);
      vel.current.set(0, 0, 0);
      return;
    }
    if(input.enabled&&navigator.getGamepads&&document.hasFocus()){
      const pad=Array.from(navigator.getGamepads()).find(g=>g?.mapping==="standard");
      const axis=(v=0)=>Math.sign(v)*Math.max(0,Math.abs(v)-.16)/.84;
      input.lookX+=axis(pad?.axes[2])*dt*2.45;
      input.lookY+=axis(pad?.axes[3])*dt*1.6;
    }
    const follow=chase.current;
    // A resting finger still owns the camera.
    const steering=look.held||Math.abs(input.lookX)+Math.abs(input.lookY)>1e-5;
    if(steering)follow.manualUntil=performance.now()+1500;
    // Release dialogue framing as soon as the player steers the camera.
    if(steering||!hud().speech)cam.current.following=false;
    cam.current.yaw -= input.lookX; cam.current.pitch = THREE.MathUtils.clamp(cam.current.pitch + input.lookY, trip.id==='lens'?-1.42:-.25, 1.15);
    input.lookX = input.lookY = 0;
    // move, relative to the camera
    const f = input.enabled ? input.f + -input.stickY : 0, r = input.enabled ? input.r + input.stickX : 0;
    const mag = trip.id==="bells"?0:Math.min(1, Math.hypot(f, r));
    const want = new THREE.Vector3(0, 0, 0);
    // Freeze the movement frame during an automatic turn. Feeding camera yaw
    // back into a held sideways input would steer the player in circles.
    if(f<-.4&&!steering&&!follow.moving)follow.manualUntil=0;
    follow.moving=mag>.08;
    const automatic=mag>.08&&(!reduced||f<-.4)&&performance.now()>follow.manualUntil&&!release.current&&
      !director.following&&(!trip.id||["stag","ice","post","cache"].includes(trip.id));
    const axis=Math.atan2(r,f);
    if(!automatic||!follow.active||Math.abs(Math.sin((axis-follow.axis)/2))>.3)follow.basis=cam.current.yaw;
    follow.axis=axis;
    follow.active=automatic;
    if (mag > 0.08) {
      const cy = follow.basis;
      const fwd = new THREE.Vector3(-Math.sin(cy), 0, -Math.cos(cy)), right = new THREE.Vector3(Math.cos(cy), 0, -Math.sin(cy));
      want.addScaledVector(fwd, f).addScaledVector(right, r).normalize();
      const walking=input.walk||mag<=.6;
      const speed = trip.id==="stag"?9.6*mag:trip.id==="ice"?7.65*mag:input.sprint ? SPRINT : walking ? WALK*Math.min(1,Math.max(.37,mag/.6)) : JOG*mag;
      want.multiplyScalar(speed);
      const targetYaw = Math.atan2(want.x, want.z);
      if(automatic){
        const delta=targetYaw-Math.PI-cam.current.yaw;
        const turn=Math.atan2(Math.sin(delta),Math.cos(delta));
        const rate=f<-.4?9:3.3;
        cam.current.yaw+=reduced?turn:THREE.MathUtils.clamp(turn*(1-Math.exp(-rate*dt)),-rate*dt,rate*dt);
      }
      let d = targetYaw - yawRef.current; d = Math.atan2(Math.sin(d), Math.cos(d));
      yawRef.current += d * Math.min(1, dt * 12);
    }
    const v = vel.current;
    const accel = trip.id==='ice'?2.9:trip.id==='stag'?(mag>.08?5.6:8.5):grounded.current ? 14 : 4;
    v.x += (want.x - v.x) * Math.min(1, dt * accel);
    v.z += (want.z - v.z) * Math.min(1, dt * accel);
    v.y += GRAV * dt;
    if (grounded.current && v.y < 0) v.y = -2;
    const now=performance.now();
    if (grounded.current) lastGround.current=now;
    if (!trip.id && take("jump") && input.enabled) jumpBuffer.current=now+145;
    if (jumpBuffer.current>now && now-lastGround.current<95 && now>busy.current) {
      v.y=JUMP; grounded.current=false; jumpBuffer.current=lastGround.current=0;
      busy.current=now+165; a.play("Jump_Start",.08,true,1.3);
    }
    ctrl.computeColliderMovement(c, { x: v.x * dt, y: v.y * dt, z: v.z * dt });
    const m = ctrl.computedMovement();
    const p = b.translation();
    const next = { x: p.x + m.x, y: p.y + m.y, z: p.z + m.z };
    // never fall through the world
    const gh = height(next.x, next.z);
    if (next.y < gh - 2) next.y = gh + 1;
    b.setNextKinematicTranslation(next);
    const wasAir = !grounded.current;
    grounded.current = v.y<=0 && ctrl.computedGrounded();
    if (grounded.current && wasAir && v.y < -4 && !release.current) { a.play("Jump_Land", 0.08, true); busy.current = performance.now() + 220; sfx("land"); }
    live.player.set(next.x, next.y - 0.9, next.z);
    live.playerYaw = yawRef.current;
    live.camYaw = cam.current.yaw;
    a.root.position.set(0, -0.9, 0);
    if (release.current) yawRef.current=cam.current.yaw+Math.PI;
    a.root.rotation.set(0,yawRef.current,0);

    // Release as the throwing hand comes over the shoulder. Sample the aim
    // at release so strafing or turning during the wind-up still works.
    if(trip.id==="stag"){input.throw=false;release.current=0;}
    if (take("throw") && input.enabled && now>busy.current) {
      busy.current=now+575; release.current=now+214;
      a.play("OverhandThrow",.06,true,1.6);
      yawRef.current=cam.current.yaw+Math.PI;
      a.root.rotation.y=yawRef.current;
    }
    handBall.current.visible=release.current>0;
    if(release.current){
      const hand=a.root.getObjectByName("middle_01_r");
      hand?.getWorldPosition(handBall.current.position);
      if(now>=release.current){
        release.current=0;handBall.current.visible=false;
        const dir=camera.getWorldDirection(new THREE.Vector3());
        const ray=new THREE.Ray(camera.position,dir);
        const pos=handBall.current.position.clone();
        const forward=new THREE.Vector3(-Math.sin(cam.current.yaw),0,-Math.cos(cam.current.yaw));
        // At low frame rates the hand may still be behind the capsule.
        const depth=pos.clone().sub(live.player).dot(forward);
        pos.addScaledVector(forward,Math.max(0,.65-depth));
        pos.y=Math.max(live.player.y+1.1,pos.y);
        let aim=ray.at(18,new THREE.Vector3()), best=Infinity;
        for (const target of live.targets.values()) {
          const d=camera.position.distanceTo(target.pos);
          const miss=ray.distanceToPoint(target.pos);
          if(d<34 && miss<target.r+.12 && d<best){aim=target.pos;best=d;}
        }
        const delta=aim.clone().sub(pos);
        const flight=THREE.MathUtils.clamp(delta.length()/23,.075,1.3);
        const vel=delta.divideScalar(flight);
        vel.y-=GRAV*flight*.5;
        setBalls(bs=>[...bs.slice(-11),{id:++bid,pos,vel,born:now}]);
        sfx("throw");
      }
    }
    // animation
    // Keep strides and footfalls in sync with movement after Rapier resolves walls.
    const hs = Math.hypot(m.x,m.z)/Math.max(dt,1e-5);
    const once = ["Jump_Start", "Jump_Land", "OverhandThrow", "Chest_Open", "PickUp_Table", "Interact", "Yes"].includes(a.current());
    if (performance.now() > busy.current || !once || (a.current()==="Yes"&&hs>.35)) {
      if(trip.id==="stag")a.play("Sitting_Idle_Loop",.28);
      else if(trip.id==="ice"&&hs>.35)a.play("Skate_Loop",.2);
      else if(trip.id==="post"&&hs>.35)a.play("Walk_Carry_Loop",.2,false,1.4);
      else if (!grounded.current) a.play("Jump_Loop", 0.2);
      else if (hs > 6.8) a.play("Sprint_Loop", 0.2,false,hs/gait[char].Sprint_Loop);
      else if (hs > 2.05) a.play("Jog_Fwd_Loop", 0.2, false, Math.max(.63,hs/gait[char].Jog_Fwd_Loop));
      else if (hs > 0.35) a.play("Walk_Loop", 0.2, false, Math.min(1.86,Math.max(.42,hs/gait[char].Walk_Loop)));
      else a.play("Idle_Loop", 0.3);
    }
    if(trip.id==="stag"){
      trip.speed=hs;
      a.play("Sitting_Idle_Loop",.28);
      a.root.position.y=-100;
    }
    if(trip.id==="post"&&hs>.35)a.play("Walk_Carry_Loop",.2,false,1.4);
    if(trip.id==="ice"&&hs>.35)a.play("Skate_Loop",.2);
    // camera: orbit behind, pull in if something is between
    const cc = cam.current;
    // over the right shoulder: the pivot sits a little right of the head, so the character stays large in frame, left of centre
    // Let the lens open a little at full stride, easing back on approach.
    const sprint=THREE.MathUtils.smoothstep(hs,5,8.5);
    const lens=camera as THREE.PerspectiveCamera;
    if(hs>.38 || !input.enabled)cc.following=false;
    cc.dialogue=THREE.MathUtils.damp(cc.dialogue,!reduced&&cc.following?1:0,5.25,dt);
    const blend=cc.dialogue,delta=cc.facing-cc.yaw;
    const yaw=cc.yaw+blend*Math.atan2(Math.sin(delta),Math.cos(delta));
    const pitch=THREE.MathUtils.lerp(cc.pitch,.038,blend);
    const fov=(lens.aspect<1?68:57)+(reduced?0:sprint*5)-blend*(lens.aspect<1?2:11);
    if(Math.abs(lens.fov-fov)>.01){
      lens.fov=THREE.MathUtils.damp(lens.fov,fov,6,dt);
      lens.updateProjectionMatrix();
    }
    if(trip.id==="lens"){
      // The viewfinder is a real eye-level lens, independent of the shoulder boom.
      a.root.position.y=-100;
      camera.position.copy(live.player);camera.position.y+=1.54;
      camera.rotation.set(-pitch,yaw,0,"YXZ");
      first.current=true;
      return;
    }
    const stride=grounded.current&&!reduced?Math.min(1,hs/4):0;
    cc.stride+=dt*hs*2.08;
    const shoulder = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw)).multiplyScalar((lens.aspect<1?.21+.13*blend:.55)+Math.sin(cc.stride)*.017*stride);
    // Ease the point the camera orbits, never the camera itself. The turn then follows the finger exactly.
    if(first.current||rig.current.distanceToSquared(live.player)>36)rig.current.copy(live.player);
    else rig.current.lerp(live.player,1-Math.exp(-dt*16));
    const head = rig.current.clone().add(new THREE.Vector3(0, THREE.MathUtils.lerp((char==="kid" ? 1.03 : 1.26)+.24*THREE.MathUtils.smoothstep(-cc.pitch,0,.08),1.418,blend)+Math.sin(cc.stride*2)*.018*stride, 0)).add(shoulder);
    // The shoulder itself can land behind a wall at a tight corner.
    if(trip.id==="stag")head.y+=.69;
    // Shorten the sideways offset before testing the camera arm.
    const pivot=head.clone().sub(shoulder);
    const wall=world.castShape(pivot,rotation,shoulder,probe,0,1,true,undefined,undefined,c);
    if(wall)head.copy(pivot).addScaledVector(shoulder,Math.max(0,wall.time_of_impact-.19));
    const back = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    const open = THREE.MathUtils.lerp(cc.dist,lens.aspect<1?2.95:1.89,blend) + sprint*.42 - (char==="kid"?.6:0);
    const hit=world.castShape(head,rotation,back,probe,0,open,true,undefined,undefined,c);
    const wallAt=hit?Math.max(.08,hit.time_of_impact-.08):open;
    let dist=wallAt;
    // Decorative props can obstruct the lens even where the player can sit.
    const avoid=(x:number,y:number,z:number,r:number)=>{
      const dx=x-head.x,dy=y-head.y,dz=z-head.z,t=dx*back.x+dy*back.y+dz*back.z;
      if(t<=0||t>dist+r)return;
      const h=r*r-(dx*dx+dy*dy+dz*dz-t*t);
      if(h>0)dist=Math.min(dist,Math.max(.18,t-Math.sqrt(h)));
    };
    // Low boughs extend several metres beyond the trunk collider.
    avoid(0,2,0,7.65);
    for(const {p:[x,y,z],yaw} of LAYOUT.benches){
      for(const s of [-.65,0,.65])avoid(x+s*Math.cos(yaw),y+.69,z-s*Math.sin(yaw),.73);
    }
    for(const z of [-21,-19.7,-18.3,-17])avoid(-2.4,1.04,z,1.13);
    for(const [key,npc] of live.interactables)if(key.startsWith("resident-"))avoid(npc.pos.x,npc.pos.y+1.25,npc.pos.z,.66);
    // Walls stop the camera at once. Boughs, benches and passers-by push it in smoothly.
    cc.reach=first.current?dist:Math.min(wallAt,THREE.MathUtils.damp(cc.reach,dist,dist<cc.reach?14:5,dt));
    dist=cc.reach;
    const want3 = head.clone().addScaledVector(back, dist);
    want3.y = Math.max(want3.y, height(want3.x, want3.z) + 0.4);
    camera.position.copy(want3);
    const ray=want3.copy(camera.position).sub(head);
    const clip=world.castShape(head,rotation,ray,probe,0,1,true,undefined,undefined,c);
    if(clip)camera.position.copy(head).addScaledVector(ray,Math.max(0,clip.time_of_impact-.02));
    if(camera.position.distanceToSquared(pivot)<.54)a.root.position.y=-100;
    first.current=false;
    camera.lookAt(head.x - back.x * 4, head.y + 0.05 - back.y * 1.5, head.z - back.z * 4);
  });

  // E: the nearest interactable in reach
  useFrame(() => {
    if(sled.run || !input.enabled||live.cinematic||director.following){input.interact=false;setHudPrompt(null);return;}
    if(trip.id){
      setHudPrompt(trip.prompt||null);
      if(input.jump){input.jump=false;endTour();return}
      if(input.interact){
        input.interact=false;
        if(trip.id==="forge")actor.current?.play("Interact",.08,true,1.5);
        useTour();
      }
      return;
    }
    if(live.rail.riding){setHudPrompt("Return to the ticket counter");return;}
    if(seat.current){setHudPrompt(live.carousel.includes(seat.current)?"Leave the carousel":"Stand up");return;}
    let best: string | null = null, bd = 1e9;
    for (const [k, it] of live.interactables) {
      const d = it.pos.distanceTo(live.player);
      // Keep the shop, rides and gifts usable even in a crowd.
      if(d>=(it.r??2.4))continue;
      const score=d+(k.startsWith("resident-")?12:0);
      if(score<bd){bd=score;best=k;}
    }
    const it = best ? live.interactables.get(best)! : null;
    setHudPrompt(it ? it.label : null);
    if (input.interact) {
      input.interact = false;
      if(it&&best?.startsWith("resident-")&&!release.current){
        yawRef.current=Math.atan2(it.pos.x-live.player.x,it.pos.z-live.player.z);
        // Place the speaker on the free side of the player's shoulder.
        cam.current.facing=yawRef.current+Math.PI+((camera as THREE.PerspectiveCamera).aspect<1?.57:.86);
        cam.current.following=true;
        actor.current?.play("Yes",.24,true);
        busy.current=performance.now()+1450;it.act();
      }else if (it && !release.current) { actor.current?.play(/gift|present|open/i.test(it.label) ? "Chest_Open" : "Interact", 0.1, true); busy.current = performance.now() + 900; it.act(); }
    }
  });

  return (
    <>
      <RigidBody ref={body} type="kinematicPosition" colliders={false} position={SPAWN} enabledRotations={[false, false, false]}>
        <CapsuleCollider ref={col} args={[0.55, 0.35]} />
        <Actor ref={actor} name={char} />
        <LightCue intensity={3.6} position={[.8,1.5,1.3]} distance={3.9} color="#ffe4c2" />
      </RigidBody>
      <Footfalls grounded={grounded} actor={actor} />
      <mesh ref={handBall} visible={false} material={ballMat}><sphereGeometry args={[.1,14,10]}/></mesh>
      {balls.map((b) => <Snowball key={b.id} b={b} onDone={() => setBalls((bs) => bs.filter((x) => x.id !== b.id))} />)}
    </>
  );
}

let lastPrompt: string | null = null;
function setHudPrompt(p: string | null) { if (p !== lastPrompt) { lastPrompt = p; setHud({ prompt: p }); } }

const ballMat = new THREE.MeshStandardMaterial({ color: 0xf4f7fb, roughness: 0.75 });
function Snowball({ b, onDone }: { b: Ball; onDone: () => void }) {
  const rb = useRef<RapierRigidBody>(null);
  const done = useRef(false);
  const last=useRef(b.pos.clone());
  useFrame(() => {
    if (done.current || !rb.current) return;
    if(performance.now()-b.born>4000){done.current=true;onDone();return;}
    const p = rb.current.translation();
    const path=new THREE.Line3(last.current,new THREE.Vector3(p.x,p.y,p.z));
    for(const target of live.targets.values()){
      if(path.closestPointToPoint(target.pos,true,new THREE.Vector3()).distanceTo(target.pos)<target.r+.11){
        done.current=true;target.hit();sfx("splat");onDone();return;
      }
    }
    last.current.copy(path.end);
  });
  return (
    <RigidBody ref={rb} position={b.pos.toArray()} linearVelocity={b.vel.toArray()} colliders={false} ccd restitution={0.1} friction={1}
      onCollisionEnter={() => { if (!done.current) {done.current=true;sfx("splat");onDone();} }}>
      <BallCollider args={[0.11]} density={0.6} />
      <mesh material={ballMat} castShadow><sphereGeometry args={[0.11, 12, 10]} /></mesh>
    </RigidBody>
  );
}
