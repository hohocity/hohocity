// The north square. Build repeated ironwork into indexed buffers once, so
// hundreds of rivets, panes and rails cost a single draw per moving assembly.
import {useEffect,useMemo,useRef} from "react";
import {useFrame} from "@react-three/fiber";
import {CuboidCollider,RigidBody} from "@react-three/rapier";
import * as T from "three";
import {ANCHOR} from "./world";
import {bakedU} from "./baked";
import {clock} from "./sky";
import {hud,live,hall} from "./state";
import {openMarket} from "./Shop";
import {sfx} from "./audio";
import {fx} from "./Town3";
import {pbr} from "./assets";

const iron=0x142d35, pine=0x135047, gold=0xe8ad56, stone=0xb1a399, red=0xa22129, coal=0x191823, snow=0xe1ecf2;
const box=new T.BoxGeometry(), ball=new T.SphereGeometry(1,8,5), barrel=new T.CylinderGeometry(1,1,1,16);
const sides=[-1,1];
const tau=2*Math.PI;
export class Batch {
  p:number[]=[]; c:number[]=[]; idx:number[]=[];
  v=new T.Vector3(); normal=new T.Vector3(); rotation=new T.Quaternion();
  add(shape:T.BufferGeometry,col:number,x:number,y:number,z:number,w:number,h:number,d:number,rz=0,rx=0,lit=0){
    const {position:a,normal:n}=shape.attributes;
    const base=this.p.length/3, color=new T.Color(col);
    this.rotation.setFromEuler(new T.Euler(rx,0,rz));
    for(let i=0;i<a.count;i++){
      const v=this.v.set(a.getX(i)*w,a.getY(i)*h,a.getZ(i)*d).applyQuaternion(this.rotation);
      this.p.push(x+v.x,y+v.y,z+v.z);
      const N=this.normal.fromBufferAttribute(n,i).applyQuaternion(this.rotation);
      const f=lit||(.46+.42*N.y+.24*N.z-.15*N.x+.18*Math.max(0,N.x));
      this.c.push(color.r*f,color.g*f,color.b*f,lit?1:0);
    }
    for(let i=0;i<shape.index!.count;i++)this.idx.push(base+shape.index!.getX(i));
  }
  block(col:number,x:number,y:number,z:number,w:number,h:number,d:number,rz=0,lit=0){
    this.add(box,col,x,y,z,w,h,d,rz,0,lit);
  }
  lamp(x:number,y:number,z:number,r:number){
    this.add(ball,0xffc570,x,y,z,r,r*1.32,r,0,0,3.8);
  }
  beam(col:number,x:number,y:number,u:number,v:number,z:number,w:number,d=w){
    this.block(col,(x+u)/2,(y+v)/2,z,Math.hypot(u-x,v-y)+.007,w,d,Math.atan2(v-y,u-x));
  }
  ring(col:number,x:number,y:number,z:number,r:number,w:number,arc=tau){
    const torus=new T.TorusGeometry(r,w,5,arc===tau?32:20,arc);
    this.add(torus,col,x,y,z,1,1,1);torus.dispose();
  }
  geo(){
    const g=new T.BufferGeometry();
    g.setAttribute("position",new T.Float32BufferAttribute(this.p,3));
    g.setAttribute("color",new T.Float32BufferAttribute(this.c,4));
    g.setIndex(this.idx);
    return g;
  }
}
const daylight={value:1};
export function finish(b:Batch){
  // Alpha carries an unlit flag rather than opacity. The lamps retain
  // their amber colour when the blue-hour skylight falls.
  const m=new T.MeshBasicMaterial({vertexColors:true});
  m.onBeforeCompile=sh=>{
    sh.uniforms.uRailDay=daylight;
    sh.uniforms.uMetal={value:pbr("planks",1).map};
    sh.vertexShader="varying vec3 vRail;\n"+sh.vertexShader.replace("#include <begin_vertex>","#include <begin_vertex>\n vRail=position;");
    sh.fragmentShader="uniform float uRailDay; uniform sampler2D uMetal; varying vec3 vRail;\n"+sh.fragmentShader.replace("#include <color_fragment>",`
      diffuseColor.rgb *= vColor.rgb * mix(mix(vec3(.46,.55,.72),vec3(1.22,1.14,1.02),uRailDay),vec3(1.),vColor.a);
      vec2 surface=vec2(vRail.x+.47*vRail.z,vRail.y-.71*vRail.z);
      float worn=texture2D(uMetal,surface*.32).g;
      float foot=mix(.42,1.,smoothstep(0.,.85,vRail.y));
      vec3 aged=vec3(.79+clamp(worn,0.,.5)*1.22)*foot;
      float lamp=.58+.46*smoothstep(0.,1.,fract(vRail.y*.73));
      diffuseColor.rgb*=mix(aged,vec3(lamp,lamp*.94,lamp*.84),vColor.a);`);
  };
  m.customProgramCacheKey=()=>"montra-station";
  return new T.Mesh(b.geo(),m);
}
const railZ=-28.5;
function viaduct(){
  const b=new Batch();
  b.block(iron,0,6.52,0,24,.4,2.8);
  for(const s of sides){
    b.block(coal,0,6.79,s*.56,24,.14,.12);
    b.block(snow,0,6.74,s*1.32,24,.09,.21);
    for(const y of [6.32,6.64,7.04])b.block(gold,0,y,s*1.42,24,.052,.065);
    for(let i=-27;i<=27;i++)b.block(iron,i*.43,6.86,s*1.37,.044,.4,.052);
    for(let i=-10;i<=10;i++){
      const x=i*.55, base=3.1+2.58*Math.sqrt(1-(x/5.85)**2);
      const x1=x+.55, end=3.1+2.58*Math.sqrt(1-(x1/5.85)**2);
      b.block(pine,x,(base+6.42)/2,s*1.22,.095,6.42-base,.19);
      if(i<10){
        b.beam(iron,x,base,x1,end,s*1.24,.33,.35);
        b.beam(gold,x,base-.13,x1,end-.13,s*1.435,.055,.05);
        b.beam(pine,x,base+.1,x1,6.3,s*1.2,.064);
      }
      if(i%2===0){
        b.lamp(x,base-.32,s*1.25,.077);
        b.block(gold,x,base-.2,s*1.25,.17,.08,.17);
        b.ring(gold,x,base+.27,s*1.39,.13,.019);
      }
    }
    // Sandstone abutments, covered platforms and frosted upper lights.
    const x=s*9;
    b.block(iron,x,3.23,0,6.86,6.46,3.36);
    for(const y of [.39,3.77,6.45,9.54])b.block(stone,x,y,0,7.16,.19,3.83);
    for(let i=0;i<5;i++){
      const a=s*(5.68+1.65*i);
      b.block(pine,a,4.74,0,.23,9.48,3.51);
      b.block(gold,a,4.74,1.78,.05,9.4,.05);
      if(i===4)continue;
      for(const side of sides){
        for(let j=0;j<3;j++){
          b.block(0xffb762,a+s*(.37+j*.45),5.16,1.69*side,.38,1.73,.04,0,.68+j*.17);
          b.block(0xffc979,a+s*(.37+j*.45),2.08,1.69*side,.38,2.44,.04,0,1.3-j*.18);
        }
        for(const y of [1.28,2.9,5.46,8.8])b.block(iron,a+s*.8,y,1.72*side,1.52,.06,.075);
      }
    }
    for(const face of sides){
      for(const y of [.88,3.51,5.9,9.12]){
        b.block(gold,x,y,face*1.82,6.87,.07,.12);
        b.block(iron,x,y-.11,face*1.8,6.94,.14,.24);
      }
      for(let i=0;i<4;i++){
        const mid=s*(6.51+i*1.65);
        for(const y of [2.77,5.04]){
          b.ring(iron,mid,y,face*1.82,.694,.09,Math.PI);
          b.ring(gold,mid,y,face*1.9,.68,.027,Math.PI);
          for(let j=1;j<6;j++){
            const a=j*Math.PI/6;
            b.beam(iron,mid,y,mid+.67*Math.cos(a),y+.67*Math.sin(a),face*1.85,.041);
          }
        }
        for(const dir of sides)b.beam(pine,mid+dir*.76,9.08,mid-dir*.76,7.18,face*1.77,.085);
        b.ring(gold,mid,8.13,face*1.84,.185,.028);
      }
    }
    b.block(coal,x,9.75,0,7.45,.3,4.19);
    b.block(snow,x,9.94,0,7.47,.12,4.22);
    b.block(gold,x,9.69,2.12,7.42,.07,.07);
    b.block(iron,s*12.32,8.11,0,.2,3.05,3.8);
    for(let i=0;i<8;i++){
      const u=s*(5.88+.84*i);
      b.lamp(u,9.34,1.92,.078);
      b.block(gold,u,9.5,1.92,.023,.21,.023);
    }
    for(const h of [0,1,2])b.block(gold,s*5.49,3.94+h*.15,0,.42,.066,3.57);
  }
  for(let i=-11;i<=11;i++){
    b.block(iron,i*.5,6.2,0,.11,.2,2.78);
    b.block(gold,i*.5,6.48,1.445,.06,.06,.04);
  }
  // Tensioned contact wires and cantilevers above the mail line.
  for(const s of sides){
    b.block(iron,s*5.62,10.22,1.53,.105,1.13,.105);
    b.add(box,iron,s*5.62,10.6,.73,.105,.102,1.79);
    b.add(box,gold,s*5.62,10.33,.96,.06,.074,1.37,0,-.55);
    b.lamp(s*5.62,10.8,1.53,.067);
  }
  for(let i=0;i<12;i++){
    const y=(j:number)=>10.56-.35*Math.sin(j*Math.PI/12);
    b.beam(iron,(i-6)*.94,y(i),(i-5)*.94,y(i+1),0,.028);
  }
  b.block(coal,0,9.78,0,12,.028,.027);
  // An enamel parcel seal at the crown of the arch.
  b.add(barrel,pine,0,5.77,1.54,.61,.13,.61,0,Math.PI/2);
  b.ring(gold,0,5.77,1.63,.59,.047);
  for(let i=0;i<3;i++){
    const a=i*Math.PI/3;
    b.block(0xffd284,0,5.77,1.68,.86,.053,.04,a,1.9);
    for(const s of sides) b.lamp(s*.37*Math.cos(a),5.77+s*.37*Math.sin(a),1.7,.04);
  }
  return finish(b);
}
function express(){
  const b=new Batch();
  for(const s of sides){
    const x=s*2.59;
    b.block(coal,x,.38,0,4.98,.19,1.66);
    b.block(red,x,1.29,0,4.87,1.75,1.69);
    b.block(iron,x,2.2,0,5.02,.16,1.87);
    b.block(snow,x,2.31,0,4.85,.09,1.8);
    b.block(pine,x,2.42,0,3.42,.15,1.05);
    b.block(snow,x,2.53,0,3.45,.07,1.1);
    for(const k of sides){
      b.beam(coal,x,2.55,x+k*.54,2.72,0,.048);
      b.beam(coal,x,2.92,x+k*.54,2.72,0,.048);
    }
    b.block(iron,x,2.915,0,.37,.037,.6);
    for(const face of sides){
      for(const y of [.6,1.1,2.01])b.block(gold,x,y,.86*face,4.88,.038,.035);
      for(let j=-3;j<=3;j++){
        const a=x+j*.64;
        b.block(gold,a,1.57,face*.866,.57,.79,.04);
        b.block(0xffbb62,a,1.57,face*.898,.496,.712,.032,0,1.48+.46*Math.cos(j*13+s));
        b.block(coal,a,1.77,face*.935,.51,.038,.03);
        b.block(0x69151f,a,.835,.86*face,.49,.28,.03);
        if(j===0||j===-2){
          b.add(ball,coal,a,1.44,.925*face,.082,.095,.063);
          b.block(coal,a,1.276,.921*face,.21,.16,.065);
        }
      }
      for(const u of [-1.75,-1.14,1.14,1.75])b.add(barrel,coal,x+u,.241,face*.63,.24,.18,.24,0,Math.PI/2);
      b.block(0xffdb89,s*5.04,1.59,face*.35,.05,.68,.54,0,1.45);
      b.lamp(5.1*s,.86,face*.53,.115);
      b.block(iron,s*5.12,.43,face*.51,.3,.12,.14);
    }
  }
  b.block(coal,0,1.24,0,.37,1.63,1.5);
  return finish(b);
}

// The exchange clock is driven by the same accelerated time as the sun.
function clocktower(){
  const b=new Batch();
  b.block(iron,0,6.85,0,3.82,5.1,3.4);
  for(const s of sides){
    b.block(stone,s*1.77,6.95,1.73,.32,5.4,.36);
    b.block(gold,s*1.77,6.95,1.94,.044,5.41,.045);
    for(let i=0;i<5;i++)b.block(0xffc673,s*(.21+i*.296),5.48,1.75,.218,1.24,.09,0,1.11);
    b.block(iron,0,5.55,1.84,3.29,.08,.09);
  }
  for(const h of [4.63,6.25,9.55]){
    b.block(gold,0,h,0,4.14,.19,3.98);
    b.block(snow,0,h+.115,0,4.21,.08,4);
  }
  for(const s of sides){
    b.beam(iron,2.45*s,9.64,0,11.55,0,.24,4.21);
    b.beam(snow,2.45*s,9.82,0,11.73,0,.12,4.23);
    b.beam(gold,2.45*s,9.64,0,11.55,2.12,.085,.06);
  }
  const spire=new T.ConeGeometry(2.75,2.16,4).rotateY(Math.PI/4);
  b.add(spire,pine,0,10.47,0,1,1,1);
  b.add(barrel,gold,0,12.16,0,.042,1.23,.042);
  b.lamp(0,12.73,0,.135);
  b.add(barrel,0xffcd7b,0,7.93,1.78,1.425,.21,1.425,0,Math.PI/2,1.84);
  for(const r of [1.54,1.42,1.02,.93])b.ring(r>1.42?gold:iron,0,7.93,1.95,r,.04);
  return finish(b);
}
function frontage(forge:boolean){
  const b=new Batch();
  const color=forge?0x75212a:pine;
  for(const s of sides){
    b.block(iron,s*2.09,1.76,0,.46,3.52,2.51);
    b.block(color,s*2.09,1.82,1.32,.43,3.6,.22);
    for(const d of sides)b.block(gold,s*2.09+d*.17,1.89,1.45,.033,3.65,.045);
    for(const h of [.28,.51,2.81,3.07])b.block(h===.51||h===3.07?gold:stone,s*2.09,h,1.31,.56,.103,.37);
    b.block(iron,s*2.09,2.74,1.71,.09,.099,.73);
    b.add(barrel,gold,s*2.09,2.51,2,.038,.5,.038);
    b.add(barrel,iron,s*2.09,2.29,2,.217,.078,.217);
    b.lamp(s*2.09,2.08,2,.164);
    b.add(barrel,gold,s*2.09,1.865,2,.142,.067,.142);
    for(const d of sides)b.block(iron,s*2.09+d*.146,2.08,2.08,.021,.43,.02);
  }
  for(const h of [3.18,4.14]){
    b.block(iron,0,h,0,5.22,.19,3.42);
    b.block(gold,0,h+.052,1.724,5.18,.055,.046);
  }
  b.block(snow,0,4.28,0,5.24,.129,3.46);
  b.block(color,0,3.65,.05,4.78,.92,3.06);
  // Sprigs, glass ornaments and lamps around the cornice.
  for(let i=-24;i<=24;i++){
    const y=3.04-.16*Math.abs(Math.sin(i*Math.PI/12));
    b.add(ball,i%2?0x17462a:0x235539,i*.1,y,1.73,.157,.13,.137);
    if(i%3===0)b.lamp(i*.1,y-.067,1.87,.045);
    if(i%3===1)b.add(ball,red,i*.1,y,1.865,.083,.088,.072);
  }
  if(forge){
    b.add(barrel,0x713634,1.45,5.19,-1.65,.665,10.38,.665);
    for(const h of [5.73,7.81,9.88,10.25]){
      b.add(barrel,iron,1.45,h,-1.65,.72,.144,.72);
      b.add(barrel,gold,1.45,h+.08,-1.65,.73,.045,.73);
    }
    for(const s of sides)b.block(iron,s*.45,.045,6.32,.076,.084,10.11);
    for(let i=0;i<16;i++)b.block(0x593525,0,.018,1.54+i*.62,1.38,.046,.23);
    b.block(coal,0,1.48,1.16,3.84,2.94,.38);
  }else{
    b.block(pine,0,1.55,1.15,3.88,3.1,.25);
    b.block(0x3c201b,0,1.42,1.32,1.9,2.84,.09);
    for(let i=-4;i<=4;i++){
      if(Math.abs(i)<3)continue;
      b.block(gold,i*.4,1.8,1.3,.39,1.9,.05);
      b.block(0xffb258,i*.4,1.8,1.34,.349,1.84,.033,0,.78+Math.sin(i*4)*.31);
      // Parcel display in the ticket windows.
      const h=.24+.19*(1+Math.sin(i*29));
      b.block([pine,red,0xb9773b][(i+6)%3],i*.4,1.21+h/2,1.534,.36,h,.35);
      b.block(gold,i*.4,1.21+h/2,1.724,.042,h,.028);
      b.block(gold,i*.4,1.21+h*.72,1.724,.36,.039,.03);
    }
    for(const s of sides){
      const x=s*1.45;
      for(const h of [1.1,2.27,2.54])b.block(iron,x,h,1.38,.87,.058,.096);
      b.block(pine,x,.55,1.79,.95,1.1,.55);
      b.block(iron,x,1.14,1.8,.98,.134,.74);
      b.block(gold,x,.58,2.123,.32,.32,.04,.785);
      b.block(gold,s*.965,1.38,1.66,.044,2.76,.08,0,1.72);
    }
  }
  return finish(b);
}
export function plaque(text:string,width:number,height:number,berry=false){
  const canvas=document.createElement('canvas');
  canvas.width=1024;canvas.height=156;
  const g=canvas.getContext('2d')!;
  g.fillStyle=berry?"#5e1417":"#08252a";g.fillRect(0,0,1024,156);
  g.strokeStyle="#c48a42";g.lineWidth=4;g.strokeRect(6,6,1012,144);
  g.lineWidth=1.5;g.strokeRect(15,15,994,126);
  g.textAlign="center";g.textBaseline="middle";g.font="bold 92px Georgia";
  g.fillStyle="#ffde9f";g.fillText(text,512,85,890);
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
  return new T.Mesh(new T.PlaneGeometry(width,height),new T.MeshBasicMaterial({map,color:new T.Color(1.75,1.4,1)}));
}

function clockDial(){
  const c=document.createElement('canvas');c.width=c.height=768;
  const ctx=c.getContext("2d")!;
  ctx.translate(384,384);
  const paper=ctx.createRadialGradient(-95,-102,4,0,0,384);
  paper.addColorStop(0,"#ffeabc");paper.addColorStop(.72,"#f5c774");paper.addColorStop(1,"#b97026");
  ctx.fillStyle=paper;ctx.fillRect(-384,-384,768,768);
  ctx.strokeStyle="#402219";
  for(const r of [50,72,195,203,326,365]){
    ctx.lineWidth=r===326?7:3;ctx.beginPath();ctx.arc(0,0,r,0,tau);ctx.stroke();
  }
  ctx.fillStyle="#301915";ctx.textAlign="center";ctx.textBaseline="middle";
  for(let i=0;i<60;i++){
    ctx.save();ctx.rotate(i*tau/60);
    ctx.fillRect(-3,-357,6,i%5?13:24);
    if(i%5===0){
      ctx.font="bold 78px Georgia";
      ctx.fillText(["XII","I","II","III","IV","V","VI","VII","VIII","IX","X","XI"][i/5],0,-258,114);
      ctx.beginPath();ctx.moveTo(-14,-78);ctx.lineTo(0,-179);ctx.lineTo(14,-78);ctx.stroke();
    }
    ctx.restore();
  }
  const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
  return new T.Mesh(new T.CircleGeometry(1.41,64),new T.MeshBasicMaterial({map,color:new T.Color(1.52,1.3,1.08)}));
}
function ticketOffice(){
  const b=new Batch();
  b.block(pine,0,1.4,0,2.45,2.8,.88);
  b.block(iron,0,.18,.14,2.65,.36,1.1);
  b.block(gold,0,.39,.14,2.54,.053,1.05);
  b.block(0xffb454,0,1.81,.45,1.92,1.36,.056,0,1.7);
  b.block(iron,0,1.02,.68,2.56,.14,.65);
  b.block(gold,0,1.085,.73,2.56,.032,.64);
  b.block(iron,0,2.93,.24,2.88,.14,1.59);
  b.block(snow,0,3.045,.24,2.92,.116,1.63);
  for(const s of sides){
    b.block(gold,s*1.105,1.47,.47,.048,2.84,.056);
    b.block(iron,s*.64,1.76,.489,.043,1.35,.057);
    b.lamp(s*1.16,2.45,.672,.093);
    for(let i=0;i<3;i++)b.block(gold,s*(.41+.083*i),1.64,.52,.034,1.08,.048);
  }
  b.block(iron,0,2.14,.5,2.13,.06,.07);
  b.ring(iron,0,1.11,.515,.35,.048,Math.PI);
  b.block(coal,0,.678,.459,1.76,.38,.065);
  b.block(gold,0,.678,.51,.207,.207,.04,Math.PI/4);
  return finish(b);
}

// A brass observation window fixed in carriage space. The view through it
// is the live scene, so snow, the giant tree and pedestrians stay in motion.
export function passengerCar(){
  const b=new Batch();
  b.block(iron,0,-1.34,0,1.56,.16,1.37);
  b.block(pine,0,-1.16,-.19,1.29,.22,.71);
  b.block(0x71342c,0,-.88,-.52,1.4,.6,.14);
  for(const s of sides){
    b.block(red,0,-1.13,s*.636,1.58,.48,.12);
    b.block(gold,0,-.864,s*.636,1.59,.056,.14);
    b.block(red,s*.742,-1.13,0,.1,.48,1.25);
    for(const k of sides){
      b.block(gold,k*.725,-.46,s*.63,.039,1.3,.039);
      b.beam(iron,0,.51,s*.74,.21,k*.62,.058);
      b.lamp(k*.69,.105,s*.61,.052);
    }
    b.block(gold,s*.75,-.61,0,.056,.062,1.29);
    b.add(box,red,0,.36,s*.34,1.71,.087,.83,0,s*.31);
    b.add(box,snow,0,.426,s*.34,1.75,.059,.84,0,s*.31);
  }
  b.block(iron,0,.28,0,.085,.62,.085);
  return finish(b);
}
function observation(){
  const b=new Batch();
  for(const s of sides){
    b.block(iron,s*1.11,0,.98,.116,2.6,.19);
    b.block(gold,s*1.048,0,.9,.018,2.6,.036);
    b.block(red,0,s*.674,1.02,5,.34,.15);
    b.block(iron,0,s*.53,1.01,5,.082,.22);
    b.block(gold,0,s*.493,1,5,.017,.24);
    b.beam(gold,s*1.04,.28,s*.84,.49,.946,.032);
    for(let i=-9;i<=9;i++)b.add(ball,gold,.14*i,.567*s,.936,.012,.012,.012);
  }
  for(const s of sides){
    // Ribbed mahogany window jambs, brass vents and leather arm rests.
    for(let j=0;j<9;j++)b.block(j%2?0x522620:0x723c23,s*(1.2+j*.107),0,1,.102,1.6,.13);
    for(let j=0;j<12;j++)b.block(gold,s*(.51+.034*j),.584,.926,.011,.073,.039);
    b.block(0x542521,s*.823,-.583,.76,.59,.134,.31);
    b.block(gold,s*.823,-.513,.76,.59,.013,.31);
    b.lamp(s*.94,.41,.89,.036);
  }
  b.add(barrel,gold,0,-.432,.907,.019,4,.019,Math.PI/2);
  return finish(b);
}
function createSquare(){
  const root=new T.Group();
  const attach=(parent:T.Group,o:T.Object3D,x:number,y:number,z:number,yaw=0)=>{
    o.position.set(x,y,z);o.rotation.y=yaw;parent.add(o);
  };
  attach(root,viaduct(),0,0,railZ);
  attach(root,ticketOffice(),-5.44,0,-26.12);
  attach(root,plaque("T I C K E T S",2.37,.47),-5.44,2.63,-25.535);
  const windowFrame=observation();
  windowFrame.visible=false;
  root.add(windowFrame);
  const tram=express();
  attach(root,tram,-5,6.86,railZ);
  const station=plaque("M O N T R A   •   R A I L W A Y S",5.57,.585);
  attach(root,station,0,6.55,railZ+1.736);
  const foundry=new T.Group(),exchange=new T.Group();
  const mouth=ANCHOR("furnace_mouth"),depot=ANCHOR("depot");
  attach(root,foundry,mouth.p[0],0,mouth.p[2],mouth.yaw);
  attach(root,exchange,depot.p[0],0,depot.p[2],.32);
  attach(foundry,frontage(true),0,0,-1.415);
  attach(exchange,frontage(false),0,0,-1.42);
  attach(foundry,plaque("T H E   F U R N A C E",4.58,.77,true),0,3.65,.175);
  attach(exchange,plaque("S A C K   E X C H A N G E",4.75,.82),0,3.65,.24);
  const marquee=new Batch();
  for(const s of sides){
    marquee.block(0xf2b454,0,3.65+s*.45,.25,4.92,.027,.07,0,4);
    marquee.block(0xf2b454,s*2.44,3.65,.25,.04,.93,.07,0,4);
    for(let j=0;j<12;j++)marquee.lamp(s*2.44,.44+.222*j,.69,.042);
    for(const h of [.24,.935])marquee.block(0x65ffdc,s*1.45,h,.771,.9,.022,.036,0,3.8);
    for(let j=0;j<20;j++)marquee.lamp((j-9.5)*.253,3.65+s*.541,.31,.039);
    for(let j=0;j<6;j++){
      const a=j*Math.PI/6;
      marquee.lamp(s*1.52*Math.sin(a),7.18+1.52*s*Math.cos(a),.29,.057);
    }
  }
  attach(exchange,finish(marquee),0,0,0);
  const doors=sides.map(s=>{
    const d=new Batch();
    d.block(iron,0,1.4,0,.94,2.8,.11);
    for(const h of [.22,1,2.6])d.block(gold,0,h,.06,.87,.047,.03);
    for(const k of sides)d.block(gold,k*.4,1.4,.065,.029,2.34,.02);
    for(const k of sides)for(let i=0;i<3;i++)d.block(0xe9a453,k*.181,1.3+i*.491,.067,.321,.435,.023,0,1.06);
    d.block(gold,-s*.28,1.22,.151,.048,.52,.072);
    d.block(gold,0,.62,.091,.29,.29,.043,.785);
    const door=finish(d);attach(exchange,door,s*.48,0,.11);
    return door;
  });
  attach(exchange,plaque("T R A D I N G   H A L L",1.94,.31),0,2.69,.26);
  const tower=clocktower();
  attach(exchange,tower,0,-.75,-1.78);
  attach(exchange,clockDial(),0,7.18,.224);
  const hand=(length:number,w:number,z:number)=>{
    const mesh=new T.Mesh(new T.BoxGeometry(w,length,.06).translate(0,length*.34,0),new T.MeshBasicMaterial({color:coal}));
    attach(exchange,mesh,0,7.18,z);return mesh;
  };
  const hour=hand(.943,.124,.27),minute=hand(1.42,.067,.35);
  const brick=pbr("brick",2);
  const stonework=new T.MeshStandardMaterial({map:brick.map,normalMap:brick.normalMap,color:0xa37469});
  attach(foundry,new T.Mesh(new T.BoxGeometry(3.9,3.12,2.86),stonework),0,1.51,-1.758);
  return {root,tram,hour,minute,windowFrame,doors};
}

export function RailSquare(){
  const {root,tram,hour,minute,windowFrame,doors}=useMemo(createSquare,[]);
  const elapsed=useRef(0),last=useRef(0);
  const mouth=ANCHOR("furnace_mouth"),depot=ANCHOR("depot");
  const carpet=useRef<T.ShaderMaterial>(null!);
  const rays=useMemo(()=>({tick:{value:0}}),[]);
  useEffect(()=>{
    live.interactables.set("tickets",{pos:new T.Vector3(-5.44,.64,-24.83),r:2.46,label:"Ride the North Pole Express",act:()=>{
      live.rail.time=0;
      live.rail.riding=true;
      sfx("bell",44);
    }});
    live.interactables.set("depot",{pos:new T.Vector3(depot.p[0]+.25,.5,depot.p[2]+1),r:2.72,label:"Enter the SACK exchange",act:()=>{hall(true);sfx("bell",50)}});
    live.interactables.set("stoke",{pos:new T.Vector3(mouth.p[0],.5,mouth.p[2]+1.24),r:2.65,label:"Stoke the furnace",act:()=>{
      if(performance.now()<fx.roarUntil)return;
      fx.roar=10;fx.roarUntil=performance.now()+2250;sfx("furnace");
    }});
    return ()=>{live.interactables.delete("tickets");live.interactables.delete("depot");live.interactables.delete("stoke");};
  },[mouth,depot]);
  useFrame((_,dt)=>{
    daylight.value=clock.day;
    const near=Math.hypot(live.player.x-depot.p[0],live.player.z-depot.p[2])<3.4;
    doors.forEach((door,i)=>door.position.x=T.MathUtils.damp(door.position.x,sides[i]*(near?1.36:.48),5,dt));
    carpet.current.uniforms.tick.value=elapsed.current;
    hour.rotation.z=-clock.t*tau*2;minute.rotation.z=-clock.t*tau*24;
    if(!hud().started||!hud().ready)return;
    // A bidirectional two-car shuttle. Slow into each platform and dwell.
    const t=elapsed.current+=Math.min(dt,.08);
    const phase=(t+2.5)%20;
    const x=(T.MathUtils.smoothstep(phase%10,0,7)*2-1)*6.94;
    tram.position.x=phase<10?x:-x;
    bakedU.uTrain.value=tram.position.x;
    live.rail.x=tram.position.x;
    windowFrame.visible=live.rail.riding&&!hud().packing;
    if(windowFrame.visible){
      live.rail.time+=Math.min(dt,.08);
      windowFrame.position.set(live.rail.x,8.43,-26.44);
      windowFrame.lookAt(live.rail.x*.71,6.1,-1);
    }
    if(tram.position.x*last.current<0 && Math.hypot(live.player.x,live.player.z-railZ)<24 && !hud().menu)sfx("bell",59);
    last.current=tram.position.x;
  });
  return <>
    <primitive object={root}/>
    <group position={depot.p} rotation-y={.32}>
      <mesh rotation-x={-Math.PI/2} position={[0,.097,2.07]}>
        <planeGeometry args={[6.6,4.4]}/>
        <shaderMaterial ref={carpet} uniforms={rays} transparent depthWrite={false} blending={T.AdditiveBlending}
          vertexShader="varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}"
          fragmentShader={`varying vec2 v;uniform float tick;void main(){
            vec2 p=(v-.5)*vec2(6.6,4.4);float r=length(p);
            float ring=abs(r-1.54);float a=atan(p.y,p.x);
            float rays=pow(.5+.5*cos(a*48.),6.);
            float line=exp(-ring*120.)+exp(-abs(r-1.38)*170.)+.7*rays*exp(-ring*12.);
            float glow=.6+.38*cos(3.*a+tick*1.9);
            vec3 col=vec3(.08,.54,.43)*exp(-r*r*.55)+vec3(1.,.65,.24)*glow*line;
            gl_FragColor=vec4(col,.85);}`}/>
      </mesh>
    </group>
    <RigidBody type="fixed" colliders={false}>
      <CuboidCollider args={[1.26,1.46,.74]} position={[-5.44,1.46,-25.89]}/>
      {sides.map(s=><CuboidCollider key={s} args={[3.42,4.9,1.76]} position={[s*9,4.9,railZ]}/>)}
      <CuboidCollider args={[2.31,2,1.39]} position={[-7.05,2,-19]} rotation={[0,.32,0]}/>
      <CuboidCollider args={[2.31,2,1.39]} position={[7.32,2,-19.28]} rotation={[0,mouth.yaw!,0]}/>
    </RigidBody>
  </>;
}

