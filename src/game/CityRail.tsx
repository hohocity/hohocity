// Aurora Line. Both flanges and car centres follow the same closed alignment.
// Model axes are +X down the line, -Z towards the centre of town.
import {useEffect,useMemo,useRef} from "react";
import {useFrame} from "@react-three/fiber";
import * as T from "three";
import {Batch,finish,plaque} from "./RailSquare";
import {outings as trip,tours,startTour} from "./outings";
import {live,setHud} from "./state";
import {height,LM,railRadius as R,railSpans} from "./world";
import {sled} from "./MiniGames";
import {openMarket} from "./Shop";
import {sfx,railJoint} from "./audio";

const H=13.8,tau=2*Math.PI;
const iron=0x24313c,pine=0x175548,red=0x952536,gilt=0xefba65,brass=0xb77a39,
 steel=0x879697,snow=0xe3eff7,oak=0x673a21,black=0x101b24;
const sides=[-1,1];
const spindle=new T.CylinderGeometry(1,1,1,24),flare=new T.CylinderGeometry(1,.56,1,20);
function roller(b:Batch,c:number,x:number,y:number,z:number,r:number,length:number){
  b.add(spindle,c,x,y,z,r,length,r,Math.PI/2);
}
function place(o:T.Object3D,a:number){
  o.position.set(R*Math.sin(a),H,R*Math.cos(a));o.rotation.y=a;
}
function alignment(){
  const b=new Batch(),n=railSpans,span=tau*R/n;
  b.block(iron,0,-.5,0,span+.2,.54,2.94);
  for(let i=0;i<14;i++)b.block(oak,span*((i+.5)/14-.5),-.17,0,.235,.16,2.71);
  b.block(0x685955,0,-7.65,0,1.05,13.95,2.18);
  for(const y of [-1.2,-2.1,-5.8,-9.5])b.block(0x968575,0,y,0,1.38,.3,2.52);
  for(const s of sides){
    for(const z of [-1.18,1.18])b.beam(iron,0,-4.6,s*3.95,-.77,z,.24,.21);
    b.block(steel,0,-.065,s*.84,span+.16,.135,.105);
    b.block(snow,0,-.2,s*1.57,span+.25,.13,.42);
    for(const y of [-.81,-.33,.38])b.block(brass,0,y,s*1.49,span+.24,.073,.079);
    for(let j=-5;j<=5;j++)b.block(iron,j*span/11,-.16,s*1.49,.045,1.12,.046);
    b.block(iron,0,.68,s*1.52,.106,1.83,.106);
    b.lamp(0,1.61,s*1.52,.129);
    for(let j=-6;j<=6;j++){
      const f=j/13,y=-.9+.95*f*f;
      b.block(iron,f*span,y,s*1.54,span/13+.02,.035,.035,1.9*f/span);
      b.block(j%3?0xffbf59:0xff4423,f*span,y-.051,s*1.555,.103,.139,.112,0,4);
    }
  }
  // Bend the section itself, so the seams meet at exactly +/- half a span.
  for(let i=0;i<b.p.length;i+=3){
    const a=b.p[i]/R,r=R+b.p[i+2];b.p[i]=Math.sin(a)*r;b.p[i+2]=Math.cos(a)*r-R;
  }
  const mesh=finish(b),all=new T.Group(),tmp=new T.Object3D();
  // Keep each arc cullable. One town-sized bound would submit the whole
  // bridge even when only the closest bend is on screen.
  for(let i=0;i<n;i+=6){
    const arc=new T.InstancedMesh(mesh.geometry,mesh.material,6);
    for(let k=0;k<6;k++){place(tmp,(i+k)*tau/n);tmp.updateMatrix();arc.setMatrixAt(k,tmp.matrix)}
    all.add(arc);
  }
  return all;
}
function frame(b:Batch){
  b.block(iron,0,.99,0,6.72,.24,2.19);
  for(const s of sides){
    b.block(black,0,.77,s*.66,6.38,.3,.22);
    b.block(brass,0,1.08,s*1.12,6.77,.054,.066);
    b.block(red,s*3.36,.87,0,.15,.32,2.31);
    b.block(iron,s*3.55,.81,0,.5,.17,.18);
    for(const z of sides)roller(b,black,s*3.53,.88,z*.73,.14,.26);
  }
}
function canopy(b:Batch,x:number,y:number,len:number){
  b.add(spindle,iron,x,y-.57,0,.019,len,.019,Math.PI/2);
  for(let i=-7;i<=7;i++){
    const a=i*.111;
    b.add(panel,i%2?0x404755:iron,x,y+1.75*(Math.cos(a)-1),Math.sin(a)*1.75,len,.12,.208,0,a);
    if(Math.abs(i)<6)b.add(panel,snow,x,y+.073+1.75*(Math.cos(a)-1),Math.sin(a)*1.75,len-.12,.04,.201,0,a);
  }
}
const panel=new T.BoxGeometry();
function engine(){
  const b=new Batch();frame(b);
  roller(b,pine,.7,2.02,0,.817,4.75);
  roller(b,black,2.75,2.02,0,.857,1.05);
  for(let i=-3;i<=5;i++)roller(b,i===5?brass:gilt,i*.54,2.02,0,.844,.046);
  for(const [r,x,c] of [[.88,3.23,iron],[.77,3.29,brass],[.705,3.32,black],[.29,3.38,red],[.195,3.43,gilt]])roller(b,c,x,2.02,0,r,.086);
  for(let i=0;i<24;i++)roller(b,steel,3.4,2.02+.603*Math.cos(i*tau/24),.603*Math.sin(i*tau/24),.037,.048);
  for(const x of [-.9,.43,2.2]){
    b.add(spindle,black,x,2.94,0,.25,.74,.25);
    b.add(spindle,brass,x,2.86,0,.36,.09,.36);
    if(x===2.2){
      b.add(flare,black,x,3.48,0,.427,.61,.427);
      b.add(spindle,brass,x,3.82,0,.456,.09,.456);
    }else{
      b.add(new T.SphereGeometry(1,16,8),brass,x,3.23,0,.28,.24,.28);
      b.add(spindle,gilt,x,3.11,0,.284,.051,.284);
    }
  }
  for(const s of sides){
    b.block(pine,-2.37,1.68,1.01*s,1.89,1.22,.12);
    b.block(brass,-2.37,2.29,1.01*s,1.89,.062,.155);
    b.block(iron,-2.37,3.23,1.01*s,1.89,.22,.12);
    for(const x of [-3.24,-2.39,-1.49])b.block(pine,x,2.66,1.01*s,.117,1.04,.115);
    for(const y of [1.22,1.46,2.41])roller(b,y>2?gilt:brass,.83,y,s*.89,.05,4.57);
    roller(b,steel,2.58,.82,s*.89,.238,1.05);
    for(let j=0;j<23;j++)b.block(gilt,-3.15+j*.283,1.18,s*1.098,.039,.039,.041);
    b.beam(red,3.25,.83,3.99,.13,s*.98,.094);
  }
  for(let k=-6;k<=6;k++)b.beam(iron,3.37,.81,4.2-.22*Math.abs(k/6),.15,k*.15,.07);
  b.block(red,4.11,.14,0,.17,.12,2.13);
  canopy(b,-2.35,3.74,2.47);
  roller(b,brass,3.18,3.02,0,.248,.53);b.lamp(3.446,3.02,0,.187);
  b.lamp(-2.35,3,0,.136);
  const group=new T.Group();group.add(finish(b));
  for(const side of sides){
    const badge=plaque("No. 44",1.22,.435,true);badge.position.set(-2.36,1.79,side*1.08);
    badge.rotation.y=side>0?0:Math.PI;group.add(badge);
  }
  return group;
}

function coach(){
  const b=new Batch();frame(b);canopy(b,0,3.91,6.98);
  for(let j=-7;j<=7;j++)b.block(j%2?oak:0x79503a,0,1.13,j*.147,6.5,.065,.143);
  b.block(red,0,1.171,0,6.52,.025,.73);
  for(const s of sides){
    const z=1.086*s;
    b.block(pine,0,1.559,z,6.56,.85,.114);
    b.block(oak,0,1.715,z*.933,6.55,.55,.052);
    b.block(oak,0,3.329,z,6.56,.43,.117);
    for(const y of [1.23,1.345,1.84,1.99,3.128,3.5])b.block(gilt,0,y,z,6.58,.036,.163);
    for(let i=-3;i<=3;i++){
      b.block(oak,i*1.053,2.55,z,.138,1.2,.144);
      b.block(brass,i*1.053,2.55,z,.052,1.2,.163);
      b.block(iron,i*1.053,1.57,z,.086,.38,.13);
      if(i!==0){
        const x=i*1.053;
        b.block(0x611c28,x,1.64,s*.72,.157,.87,.52);
        b.block(0x912b36,x-.225*Math.sign(i),1.45,s*.72,.51,.144,.56);
        b.block(gilt,x,2.06,s*.72,.174,.035,.52);
        b.block(oak,x,1.364,s*.72,.144,.45,.54);
      }
      b.block(gilt,i*1.053,2.015,z,.15,.048,.26);
      for(let j=-1;j<=1;j++)b.block(0x861f28,i*1.053+j*.049,2.79,z*.894,.054,.69,.061,j*.035);
    }
    b.block(oak,s*3.22,2.31,0,.1,2.34,2.12);
    b.block(pine,s*3.163,2.21,0,.044,2.12,.84);
    b.block(0xffc574,s*3.13,2.55,0,.032,.74,.55,0,1.45);
    b.block(gilt,s*3.125,2.04,.29,.062,.08,.15);
    b.block(brass,0,3.28,s*.682,6.34,.041,.04);
  }
  for(let i=-2;i<=2;i++){
    const x=i*1.24;b.add(spindle,brass,x,3.61,0,.035,.42,.035);
    b.add(flare,brass,x,3.41,0,.206,.114,.206,Math.PI);
    b.lamp(x,3.323,0,.115);
  }
  const car=new T.Group();car.add(finish(b));
  for(const sign of sides){
    const title=plaque("A U R O R A   •   M O N T R A",3.28,.388,true);
    title.position.set(0,1.595,1.17*sign);title.rotation.y=sign>0?0:Math.PI;car.add(title);
  }
  return car;
}
function undergear(){
  const wheel=new Batch(),rods=new Batch();
  for(const side of sides){
    for(const [r,w,c] of [[.482,.044,steel],[.423,.046,red],[.12,.046,gilt]])wheel.ring(c,0,0,side*.84,r,w);
    for(let i=0;i<8;i++){
      const x=.431*Math.sin(i*Math.PI/8),y=.431*Math.cos(i*Math.PI/8);
      wheel.beam(red,x,y,-x,-y,side*.84,.041);
    }
    if(side===1)wheel.add(spindle,steel,0,0,0,.087,1.91,.087,0,Math.PI/2);
    rods.block(steel,0,0,side*.981,4.49,.107,.061);
    for(let i=-2;i<=2;i++)rods.ring(brass,i*1.112,0,side*.98,.086,.031);
  }
  return {wheel:finish(wheel),rods:finish(rods)};
}
function platform(){
  const stop=new T.Group(),b=new Batch();
  // A matching canopy at the summit and at the ticket office in the square.
  for(const s of sides){
    b.block(pine,s*1.25,1.57,0,.108,3.15,.13);
    for(const y of [.12,.43,2.48,2.77])b.block(brass,s*1.25,y,0,.17,.071,.178);
    b.beam(iron,s*1.25,2.08,s*.51,2.81,0,.072);
    b.lamp(s*1.25,2.37,.13,.094);
    b.beam(pine,s*1.57,3.14,0,3.55,0,.17,1.08);
    b.beam(snow,s*1.57,3.26,0,3.67,0,.084,1.12);
    b.block(oak,s*1.12,.44,.08,.127,.87,.93);
  }
  b.block(pine,0,.58,-.23,2.53,1.15,.19);
  b.block(oak,0,1.13,.048,2.54,.11,.81);
  b.block(gilt,0,1.06,.45,2.54,.036,.04);
  for(let i=-7;i<=7;i++)b.lamp(i*.19,2.65,.17,.032);
  stop.add(finish(b));
  const name=plaque("AURORA LINE",2.84,.51),ticket=plaque("CITY TOUR    /    BOARD",2.1,.36,true);
  name.position.set(0,2.972,.12);ticket.position.set(0,.68,.463);stop.add(name,ticket);
  return stop;
}
// South entrance below the observation platform. The centre aisle stays clear.
function concourse(){
  const root=new T.Group(),b=new Batch();
  for(const s of sides){
    for(const z of [62.6,66.6]){
      const x=s*3.8;
      b.block(iron,x,1.78,z,.32,5,.32);
      for(const y of [.18,.46,3.3,3.84])b.block(brass,x,y,z,.44,.114,.44);
      b.block(pine,x,.11,z,.47,1,.47);
      b.beam(pine,x,2.73,s*2.53,3.96,z,.19);
      b.lamp(x,3.04,z-.27,.145);
    }
    b.beam(pine,0,5.19,s*4.5,4,64.6,.25,5.55);
    b.beam(snow,0,5.37,s*4.51,4.18,64.6,.14,5.61);
    b.beam(brass,0,5.19,s*4.52,4,61.78,.078);
    b.block(pine,s*2.68,1.73,66.6,2.28,4.54,.36);
    for(let i=0;i<5;i++){
      const x=s*(1.8+i*.425);
      b.block(0xffba74,x,2.05,66.405,.361,2.51,.055,0,1.19);
      for(const y of [1.24,2.95])b.block(iron,x,y,66.34,.41,.07,.1);
    }
    // Brass-framed sliding doors and vertical shafts up to the platform.
    b.block(steel,s*.72,1.34,66.35,1.41,3.78,.44);
    b.block(iron,s*.72,1.63,66.12,1.12,2.71,.04);
    b.block(0xffcd77,s*.72,1.86,66.095,.91,1.75,.035,0,.68);
    b.block(gilt,s*.14,1.51,66.01,.05,.72,.08);
    b.block(pine,s*1.56,6.53,67,.21,13.37,.28);
    for(let j=0;j<5;j++)b.beam(brass,s*1.56,4+j*1.91,0,5.91+j*1.91,67,.095);
    b.block(0xffcc75,s*2,.046,63,.074,.035,6.7,0,1.5);
  }
  for(let j=-15;j<=15;j++)b.lamp(j*.275,3.87,61.8,.048);
  b.block(iron,0,4,64.6,8.87,.21,5.49);
  b.block(iron,0,-.28,64.12,8.25,.599,6.16);
  b.block(red,0,.039,63.42,3.87,.025,5.56);
  b.ring(gilt,0,4.5,61.74,.425,.043);
  b.beam(brass,0,4.5,-.25,4.66,61.72,.065);
  b.beam(brass,0,4.5,.16,4.76,61.72,.053);
  root.add(finish(b));
  for(const [text,y,z,w,h] of [["AURORA STATION",3.35,61.72,5.36,.82],["PLATFORM  01    /    CITY LOOP",3.62,66,3.85,.41]] as const){
    const sign=plaque(text,w,h,true);sign.rotation.y=Math.PI;sign.position.set(0,y,z);root.add(sign);
  }
  return root;
}
function railMarker(){
  const c=document.createElement("canvas");c.width=512;c.height=264;
  const g=c.getContext("2d")!;
  g.fillStyle="#071e2e";g.strokeStyle="#ffd68e";g.lineWidth=6;
  g.beginPath();g.roundRect(8,8,496,206,32);g.fill();g.stroke();
  g.fillStyle="#ffdf9e";g.beginPath();g.moveTo(230,226);g.lineTo(282,226);g.lineTo(256,258);g.fill();
  g.beginPath();g.roundRect(208,28,96,79,17);g.fill();
  g.fillStyle="#071e2e";g.fillRect(217,40,78,36);
  for(const s of sides){
    g.beginPath();g.arc(256+s*31,91,7,0,tau);g.fill();
    g.beginPath();g.moveTo(256+s*26,107);g.lineTo(256+s*43,127);g.stroke();
  }
  g.fillStyle="#ffdf9e";g.textAlign="center";g.font="bold 48px Georgia";g.fillText("CITY LOOP",256,188);
  const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;
  const sign=new T.Sprite(new T.SpriteMaterial({map,depthWrite:false,toneMapped:false}));
  sign.scale.set(3.2,1.65,1);return sign;
}
function station(){
  const root=new T.Group(),desk=platform(),top=desk.clone(true);
  desk.position.set(3.2,0,-22.62);root.add(desk,concourse());
  const icon=railMarker(),south=icon.clone();
  icon.position.set(3.2,4.69,-22.3);south.position.set(0,6.45,61.9);root.add(icon,south);
  top.position.set(0,H+1.13,R+4.13);top.rotation.y=Math.PI;root.add(top);
  const b=new Batch();
  b.block(iron,0,H+.77,R+3.06,10,.72,3.05);
  for(const s of sides){
    b.block(0x937763,s*3.82,7,R+3,1.27,15,2.67);
    for(let k=0;k<6;k++)b.block(brass,s*3.82,3+k*1.86,R+3,1.42,.135,2.78);
  }
  const mail=plaque("SLEIGH  MAIL",2.19,.424,true);
  mail.position.set(-2.42,2.676,-21.95);root.add(mail);
  for(const s of sides){
    b.block(pine,-2.42+s*1.04,1.39,-22.03,.072,2.78,.08);
    b.lamp(-2.42+s*1.04,2.97,-22.03,.094);
  }
  const toy=plaque("TOY  FACTORY",3.7,.61,true);toy.position.set(0,3.64,-33.05);root.add(toy);
  root.add(finish(b));return root;
}
function steamTrail(){
  const c=document.createElement("canvas");c.width=c.height=64;
  const ctx=c.getContext("2d")!,g=ctx.createRadialGradient(32,32,0,32,32,32);
  g.addColorStop(0,"#f5eff0d9");g.addColorStop(.52,"#d1d4df88");g.addColorStop(1,"#bdd1df00");
  ctx.fillStyle=g;ctx.fillRect(0,0,64,64);
  const map=new T.CanvasTexture(c);
  return Array.from({length:10},()=>new T.Sprite(new T.SpriteMaterial({map,transparent:true,depthWrite:false})));
}
function buildLine(){
  const root=new T.Group(),loco=engine(),car=coach(),cars=[loco,car,car.clone(true),car.clone(true)];
  const steam=steamTrail(),{wheel,rods}=undergear(),wheels=new T.InstancedMesh(wheel.geometry,wheel.material,20);
  const gear=new T.InstancedMesh(rods.geometry,rods.material,4);
  wheels.frustumCulled=gear.frustumCulled=false;
  root.add(alignment(),station(),...cars,...steam,wheels,gear);
  return {root,cars,steam,wheels,gear};
}
export function CityRail(){
  const {root,cars,steam,wheels,gear}=useMemo(buildLine,[]);
  const tmp=useMemo(()=>new T.Object3D(),[]);
  const phase=useRef(-.65),joint=useRef(-1);
  useEffect(()=>{
    live.interactables.set("terminal",{pos:new T.Vector3(LM.terminal.x,LM.terminal.y,LM.terminal.z),r:3,label:"Board the Aurora Line",act:()=>startTour(tours.find(t=>t[0]==="loop")!)});
    live.interactables.set("factory",{pos:new T.Vector3(1.95,height(1.95,-31),-31),label:"Watch the toy factory pack SACK",act:()=>{
      if(live.cinematic||sled.run)return;
      openMarket();sfx("factory");setHud({packing:performance.now()});
    }});
    return ()=>{live.interactables.delete("terminal");live.interactables.delete("factory")};
  },[]);
  useFrame((_,dt)=>{
    const aboard=trip.id==="loop";
    // Ramp up and brake at the same platform. The integral spans exactly one lap.
    const p=Math.min(1,trip.time/56);
    phase.current=aboard?tau*p-.85*Math.sin(tau*p):(phase.current+Math.min(dt,.1)*.103)%tau;
    const a=phase.current,spin=-a*R/.526;
    if(aboard&&Math.floor(R*a/4.8)!==joint.current){joint.current=Math.floor(R*a/4.8);railJoint()}
    for(let i=0;i<cars.length;i++){
      const body=cars[i],angle=a+(1-i)*7.57/R;
      place(body,angle);body.updateMatrix();
      if(aboard&&i===1){trip.ride.copy(body.position);trip.yaw=angle;
        if(!trip.exterior)trip.ride.add(tmp.position.set(.53,0,-.48).applyQuaternion(body.quaternion))}
      tmp.rotation.set(0,0,spin);
      for(let j=-2;j<=2;j++){
        tmp.position.set(j*1.112,.526,0);tmp.updateMatrix();tmp.matrix.premultiply(body.matrix);
        wheels.setMatrixAt(i*5+j+2,tmp.matrix);
      }
      tmp.rotation.set(0,0,0);tmp.position.set(.246*Math.cos(spin),.526+.246*Math.sin(spin),0);
      tmp.updateMatrix();tmp.matrix.premultiply(body.matrix);gear.setMatrixAt(i,tmp.matrix);
    }
    wheels.instanceMatrix.needsUpdate=gear.instanceMatrix.needsUpdate=true;
    for(let i=0;i<steam.length;i++){
      const s=steam[i],f=(a*52+i/steam.length+100)%1;
      s.position.set(2.2-f*6,3.84+f*3.5,.35*Math.sin(i)*f).applyMatrix4(cars[0].matrix);
      s.scale.setScalar(.54+2.36*f);s.material.opacity=.59*(1-f);
    }
  });
  return <primitive object={root}/>;
}

