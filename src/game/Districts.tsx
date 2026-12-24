import {streamTexture} from "./textureStream";
import {useMemo} from "react";
import {LightCue} from "./LocalLights";
import * as T from "three";
import {Batch,finish} from "./RailSquare";
import {blocks,type Lot} from "./blocks";
import {bakedU} from "./baked";
import {rng} from "./world";

const iron=0x151e23, copper=0x406b61, brass=0xc09757, snow=0xe7ecf5, stone=0xb6a695;
const paints=[0x183c37,0x591d21,0x433026], signs=blocks.flat().map(l=>l.sign);
const half=Math.PI/2, sides=[-1,1];
const cylinder=new T.CylinderGeometry(1,1,1,32);
const tube=new T.CylinderGeometry(1,1,1,8);
const knob=new T.SphereGeometry(1,8,5);
const ball=new T.SphereGeometry(1,24,12);
const roof=new T.SphereGeometry(1,40,14,0,2*Math.PI,0,half);

// Four small atlases, sampled in a single opaque pass per street. Lit and
// sleeping windows share the same Cycles bake. Keep the masonry in skylight.
function facades(){
  const canvas=document.createElement("canvas");canvas.width=1024;canvas.height=2048;
  const g=canvas.getContext("2d")!;
  signs.forEach((text,i)=>{
    const y=i*90;
    g.fillStyle=["#112322","#401219","#211d1b"][i%3];g.fillRect(0,y,1024,90);
    g.strokeStyle="#ae884d";g.lineWidth=2;g.strokeRect(8,y+6,1008,78);
    g.fillStyle="#ffdf98";g.font="bold 54px Georgia";g.textBaseline="middle";g.textAlign="center";
    g.fillText(text.split("").join(" "),512,y+47,907);
    for(const x of [43,981])g.fillText("✦",x,y+48,31);
  });
  const board=new T.CanvasTexture(canvas);
  const load=(path:string)=>streamTexture(path);
  const maps={bays:load("/game/town/bays.webp"),slates:load("/ph/tex/roof_slates_02.webp"),rock:load("/ph/tex/old_sandstone_02.webp"),board};
  for(const t of Object.values(maps)){
    t.anisotropy=4;t.colorSpace=T.SRGBColorSpace;t.wrapS=t.wrapT=T.RepeatWrapping;
  }
  const m=new T.MeshBasicMaterial();
  m.name="Terrace";
  m.onBeforeCompile=shader=>{
    for(const [key,value] of Object.entries(maps))shader.uniforms[key]={value};
    shader.uniforms.daylight=bakedU.uDay;
    shader.vertexShader="attribute vec4 panel; varying vec4 cell; varying vec3 wp;\n"+shader.vertexShader.replace("#include <begin_vertex>",
      "#include <begin_vertex>\ncell=panel;wp=position;");
    shader.fragmentShader=`
      uniform sampler2D bays,slates,rock,board;
      varying vec4 cell; varying vec3 wp; uniform float daylight;
    `+shader.fragmentShader.replace("#include <map_fragment>",`
      vec3 sky=mix(vec3(.225,.29,.424),vec3(.96,.95,1.),daylight);
      vec2 uv=cell.xy;
      vec3 paint;
      if(cell.z<5.5){
        bool shop=cell.z>2.5;
        float style=shop?cell.z-3.:cell.z;
        vec2 tex=(vec2(style,shop?0.:1.)+.005+.99*uv)/vec2(3.,2.);
        vec3 c=texture2D(bays,tex).rgb;
        vec2 bounds=abs(uv-.5);
        float glass=step(bounds.x,shop?.374:style<.5?.224:style<1.5?.21:.245)*step(bounds.y,shop?.361:.324);
        float warmth=smoothstep(.068,.41,c.r)*glass;
        vec3 N=normalize(cross(dFdx(wp),dFdy(wp)));
        float edge=pow(1.-abs(dot(normalize(cameraPosition-wp),N)),4.);
        float ao=.62+.38*smoothstep(0.,.23,1.-uv.y);
        float glow=cell.w*(1.09-.58*daylight);
        paint=c*sky*ao*(1.-.88*glass);
        paint+=warmth*glow*c*vec3(1.42,.91,.46);
        paint+=glass*(.02+.19*edge)*sky;
        paint+=vec3(.11,.036,.009)*glow*(1.-glass)*max(0.,1.-length(bounds*vec2(2.,1.4)));
      }else if(cell.z<6.5){
        vec3 c=texture2D(slates,uv).rgb;
        float dust=smoothstep(.44,.77,c.r*.86+cell.w*.52);
        paint=mix(vec3(.34,.45,.55)*c,vec3(.76,.83,.93),dust)*sky;
      }else if(cell.z<7.5){
        paint=texture2D(rock,uv).rgb*vec3(1.,1.19,1.61)*sky*cell.w;
      }else{
        paint=texture2D(board,vec2(uv.x,1.-(cell.w*90.+88.-86.*uv.y)/2048.)).rgb*vec3(1.37,1.21,1.);
      }
      diffuseColor.rgb=paint;
    `);
  };
  m.customProgramCacheKey=()=>"cycles-bays-v1";
  return m;
}
class Panels {
  p:number[]=[]; cell:number[]=[]; idx:number[]=[];
  // Width measured along local X. Optional inset at the eaves for hips.
  face(x:number,y:number,z:number,w:number,h:number,id:number,light:number,du=1,dv=1,lean=0,hip=0){
    const start=this.p.length/3;
    for(const t of [0,1])for(const u of [0,1]){
      this.p.push(x+(u-.5)*(w-2*t*hip),y+h*t,z-t*lean);
      this.cell.push(u*du,t*dv,id,id===6?t:light);
    }
    this.idx.push(start,start+1,start+2,start+2,start+1,start+3);
  }
  mesh(m:T.Material){
    const geom=new T.BufferGeometry();geom.setIndex(this.idx);
    geom.setAttribute("position",new T.Float32BufferAttribute(this.p,3));
    geom.setAttribute("panel",new T.Float32BufferAttribute(this.cell,4));
    return new T.Mesh(geom,m);
  }
}
function move(p:number[],start:number,x:number,z:number,yaw:number){
  const c=Math.cos(yaw),s=Math.sin(yaw);
  for(let i=start;i<p.length;i+=3){
    const a=p[i],b=p[i+2];p[i]=x+a*c+b*s;p[i+2]=z+b*c-a*s;
  }
}
function balcony(b:Batch,x:number,y:number,w:number){
  b.block(stone,x,y+.21,.32,w,.16,.77);
  b.block(snow,x,y+.304,.36,w+.03,.045,.755);
  for(const lip of [.4,1.04,1.13])b.block(lip>1.1?brass:iron,x,y+lip,.69,w,.043,.044);
  const n=Math.ceil(w/.177);
  for(let i=0;i<=n;i++)b.block(iron,x+w*(i/n-.5),y+.69,.687,.029,.858,.028);
  for(const k of sides){
    b.block(iron,x+k*w/2,y+1.12,.37,.04,.051,.66);
    b.add(box,iron,x+k*w*.39,y-.022,.324,.075,.073,.66,0,-.61);
  }
}
function lot(b:Batch,f:Panels,l:Lot,detail:boolean){
  const {width:w,depth:d,floors,style:id,sign}=l;
  const first=b.p.length,start=f.p.length,rand=rng(signs.indexOf(sign)*31+3);
  const H=3.2+(floors-1)*3.04,cap=2.23,cut=Math.min(.97,d*.31);
  const paint=paints[id],hall=sign.includes("MONTRA");
  b.block(iron,0,-.34,-d*.5,w,1,d);
  b.block(iron,0,H-.09,-d*.5,w,.2,d);
  b.block(snow,0,H+cap-.098,-d*.5,w-cut*2+.23,.25,d-cut*2+.21);
  for(let wall=0;wall<4;wall++){
    const side=wall%2===1,front=wall===0,span=side?d:w,extent=side?w:d;
    const a=b.p.length,u=f.p.length;
    const bays=Math.max(1,Math.round(span/2.85)),step=span/bays;
    f.face(0,H,.11,span+.22,cap,6,1,span/3,1.2,cut+.11,cut+.11);
    for(let i=0;i<bays;i++){
      const x=step*(i+.5)-span/2;
      const bay=front&&id!==1&&i===0&&step>2.4;
      if(front)f.face(x,.06,0,step,3.14,id+3,.24+rand()*.395);
      else f.face(x,.06,0,step,3.14,7,.8,step*.56,1.52);
      for(let k=1;k<floors;k++){
        const y=3.2+(k-1)*3.04;
        const lit=rand()>.34?.38+rand()*.69:.022;
        const push=bay?.39:0;
        f.face(x,y,push,step,3.04,id,lit);
        if(bay)b.block(stone,x,y+1.52,.17,step-.008,3.04,.426);
        if(front || (side && detail)){
          for(const r of [.31,2.62])b.block(stone,x,y+r,push+.054,step*.69,.104,.212);
          if(detail)b.block(snow,x,y+.378,push+.102,step*.69,.05,.158);
          if(front&&detail&&k===1&&!bay)balcony(b,x,y,step*.82);
        }
      }
      if(front && (i%2===0||bays===2)){
        b.block(iron,x,H+.73,-.37,1.32,1.45,.86);
        f.face(x,H+.15,.068,1.31,1.32,id,rand()>.6?.55:.04);
        for(const k of sides)b.block(snow,x+k*.368,H+1.62,-.39,.85,.105,1.12,-k*.39);
      }
    }
    b.block(iron,0,H-.19,.02,span+.075,.14,.21);
    b.block(stone,0,H-.052,.065,span+.24,.16,.32);
    b.block(snow,0,H+.044,.139,span+.26,.055,.223);
    b.block(stone,0,3.165,.062,span+.11,.178,.25);
    if(front){
      if(detail && !hall){
        const hinge=span*.5-.285;
        b.block(iron,hinge,4.03,.887,.071,.076,1.788);
        b.block(snow,hinge,4.091,.883,.093,.05,1.778);
        b.add(box,iron,hinge,4.281,.56,.049,.059,1.11,0,.47);
        for(const t of sides){
          b.block(brass,hinge,3.857,1.068+t*.502,.028,.318,.045);
          b.block(brass,hinge,3.469+t*.265,1.07,.135,.049,1.61);
          const signAt=f.p.length;
          f.face(0,3.21,0,1.57,.513,8,signs.indexOf(sign));
          move(f.p,signAt,hinge+t*.077,1.07,t*half);
        }
        b.block(paint,hinge,3.47,1.07,.135,.505,1.61);
      }
      const awning=id===1?copper:0x60232a;
      b.block(paint,0,2.833,.133,span,.57,.25);
      f.face(0,2.61,.264,Math.min(7.1,span*.915),.455,8,signs.indexOf(sign));
      for(const k of sides){
        const x=k*(span*.5-.125);
        b.block(paint,x,1.315,.116,.245,2.63,.274);
        b.block(stone,x,.205,.14,.31,.42,.32);
        b.block(iron,x,H/2+1.55,.107,.085,H-3.1,.115);
        b.block(brass,x,1.45,.255,.026,2.27,.027);
      }
      entrance(b,bays%2?0:span*.046,paint);
      if(detail){
        for(let i=1;i<Math.floor(span/.285);i++)b.block(stone,-span/2+i*.285,H-.27,.092,.15,.17,.169);
        b.add(box,awning,0,2.345,.555,span-.37,.081,.968,0,.388);
        b.block(awning,0,2.096,.991,span-.37,.155,.07);
        b.block(brass,0,2.038,1.021,span-.37,.02,.018);
        for(let i=0;i<bays;i++){
          const x=(i+.5)*step-span/2;
          b.block(brass,x,2.225,.78,.31,.125,.18);
          b.lamp(x,2.135,.78,.066);
        }
      }
    }
    const angle=wall*half,x=Math.sin(angle)*extent/2,z=Math.cos(angle)*extent/2-d/2;
    move(f.p,u,x,z,angle);move(b.p,a,x,z,angle);
  }
  const flueX=w*.317;
  b.block(0x783f32,flueX,H+1.39,-d*.57,.84,3.36,.75);
  b.block(stone,flueX,H+3.1,-d*.57,.969,.182,.851);
  for(const s of sides)b.add(tube,0x703e31,flueX+.218*s,H+3.43,-d*.57,.143,.54,.143);
  if(hall){
    cupola(b,H,-d*.5);
    // Stone pediment and balustrade below the lantern.
    b.block(stone,0,H+.46,-.04,6.75,1.25,.49);
    b.block(iron,0,H+1.11,-.03,6.91,.28,.56);
    b.block(stone,0,H+1.65,-.19,5.06,1.21,.47);
    for(const k of sides){
      b.beam(stone,0,H+2.84,3.53*k,H+1.18,.14,.31,.37);
      b.beam(snow,0,H+3.01,3.53*k,H+1.35,.18,.095,.41);
    }
    b.ring(brass,0,H+1.98,.194,.47,.058);
    b.block(iron,0,H+.42,.23,5.82,.738,.176);
    f.face(0,H+.094,.332,5.7,.654,8,signs.indexOf(sign));
  }
  move(b.p,first,l.x,l.z,l.yaw);move(f.p,start,l.x,l.z,l.yaw);
}
const box=new T.BoxGeometry();

function cupola(b:Batch,H:number,z:number){
  const base=H+1.87;
  b.add(cylinder,stone,0,base,z,3.02,2.1,3.02);
  b.add(cylinder,0xffb864,0,base+1.76,z,2.69,1.88,2.69,0,0,1.27);
  for(const [k,r] of [[.78,3.17],[1.17,2.92],[2.63,2.97],[2.84,3.11]]){
    b.add(cylinder,k===2.63?brass:stone,0,base+k,z,r,.19,r);
  }
  b.add(roof,copper,0,base+2.88,z,3,3.38,3);
  for(let i=0;i<24;i++){
    const a=i*Math.PI/12;
    b.add(tube,iron,2.695*Math.sin(a),base+1.79,z+2.695*Math.cos(a),.089,1.78,.089);
    if(i%2)continue;
    const start=b.p.length;
    for(let j=0;j<8;j++){
      const t=j*Math.PI/16,v=t+Math.PI/16;
      b.beam(brass,3.02*Math.cos(t),base+2.88+3.4*Math.sin(t),3.02*Math.cos(v),base+2.88+3.4*Math.sin(v),0,.056);
    }
    move(b.p,start,0,z,a);
  }
  b.add(cylinder,iron,0,base+6.45,z,.58,.45,.58);
  b.add(cylinder,brass,0,base+7.22,z,.053,1.63,.053);
  b.add(ball,brass,0,base+7,z,.32,.42,.32);
  b.lamp(0,base+8.12,z,.106);
}
// Solid doors, transoms and fanlights break up the repeated window bays.
function entrance(b:Batch,x:number,paint:number){
  b.block(stone,x,.115,.22,1.63,.21,.63);
  b.block(iron,x,1.34,.114,1.44,2.46,.223);
  b.block(paint,x,1.32,.227,1.16,2.24,.05);
  for(const s of sides){
    b.block(paint,x+s*.641,1.32,.21,.105,2.48,.145);
    b.block(brass,x+s*.593,1.32,.28,.019,2.36,.028);
    for(const y of [.63,1.34]){
      b.block(iron,x+s*.25,y,.26,.446,.61,.035);
      b.block(paint,x+s*.25,y,.285,.384,.55,.046);
    }
    b.block(0xffbe70,x+s*.253,1.99,.271,.457,.53,.025,0,.55);
    b.block(iron,x+s*.253,1.99,.294,.025,.53,.042);
  }
  b.block(brass,x,1.018,.285,.32,.07,.045);
  b.add(knob,brass,x+.4,1.09,.351,.054,.054,.054);
  b.block(0xffc185,x,2.37,.257,1.05,.112,.041,0,.79);
}
function pavilion(){
  const b=new Batch();
  const drum=new T.CylinderGeometry(1,1,1,8).rotateY(Math.PI/8);
  const cap=new T.CylinderGeometry(.24,1,1,8).rotateY(Math.PI/8);
  b.add(drum,iron,0,4.82,46,5.27,.65,5.27);
  b.add(cap,copper,0,5.88,46,5.31,1.51,5.31);
  b.add(drum,brass,0,6.66,46,1.307,.16,1.307);
  b.add(drum,0xffc478,0,7.11,46,.984,.787,.984,0,0,1.15);
  b.add(cap,iron,0,7.91,46,1.32,.96,1.32);
  b.add(knob,brass,0,8.49,46,.152,.227,.152);
  b.add(drum,copper,0,1,46,1.853,.375,1.853);
  b.add(drum,0x6c432a,0,4.481,46,4.57,.087,4.57);
  b.add(drum,0xffc478,0,4.394,46,1.128,.099,1.128,0,0,1.48);
  b.add(drum,brass,0,4.434,46,1.202,.104,1.202);
  for(const y of [1.203,1.46])b.add(drum,brass,0,y,46,1.881,.054,1.881);
  for(let i=0;i<8;i++){
    const a=i*Math.PI/4,k=b.p.length;
    b.block(brass,0,4.53,4.89,4.062,.058,.084);
    b.block(snow,0,5.13,4.88,4.096,.079,.199);
    b.block(iron,.377,7.118,.898,.071,.91,.078);
    b.block(brass,0,4.858,4.894,3.32,.028,.047);
    for(const s of sides){
      const x=1.686*s;
      for(const h of [.61,4.47])b.add(drum,iron,x,h,4.065,.381,.373,.381);
      for(const h of [.84,4.237])b.add(drum,brass,x,h,4.065,.343,.099,.343);
      b.beam(iron,x,3.5,.75*s,4.55,4.065,.137,.153);
      b.ring(brass,x*.841,4.264,4.065,.155,.029);
    }
    for(let j=-2;j<=2;j++)b.lamp(j*.58,4.436,4.74,.053);
    move(b.p,k,0,46,a);
    const start=b.p.length;
    b.beam(brass,1.22,6.677,5.335,5.158,0,.066);
    move(b.p,start,0,46,a+Math.PI/8);
  }
  return finish(b);
}

// Lean the frame against a kerb post. Both wheels, chain, saddle,
// cables and spokes are part of the same static street mesh.
function bicycle(b:Batch,x:number,z:number,yaw:number,paint:number){
  const first=b.p.length;
  for(const s of sides){
    const hub=s*.526;
    b.ring(iron,hub,.354,0,.329,.026);
    b.ring(0x99958d,hub,.354,0,.303,.009);
    for(let i=0;i<11;i++){
      const u=Math.cos(i*Math.PI/11)*.306,v=Math.sin(i*Math.PI/11)*.306;
      b.beam(0x99958d,hub-u,.354-v,hub+u,.354+v,0,.005);
    }
    b.block(brass,hub,.354,0,.054,.054,.085);
  }
  for(const [a,h,c,y] of [[-.526,.354,-.06,.32],[-.526,.354,-.184,.745],[-.056,.32,-.246,.897],[-.184,.745,.342,.77],[-.056,.32,.38,.659],[.526,.354,.27,1.057]]){
    b.beam(paint,a,h,c,y,.022,.04);
  }
  b.block(iron,.274,1.044,.012,.036,.038,.537);
  b.add(knob,0x472b1d,-.238,.912,0,.148,.047,.092);
  b.ring(iron,-.06,.32,.049,.089,.015);
  b.beam(iron,-.061,.24,-.54,.33,.044,.017);
  b.block(brass,.51,.861,.03,.304,.165,.348);
  for(let j=0;j<6;j++)b.block(0x79542a,.51,.79+j*.029,.03,.31,.012,.36);
  b.block(iron,-.515,.728,0,.414,.026,.211);
  b.beam(iron,-.662,.73,-.526,.354,.06,.015);
  move(b.p,first,x,z,yaw);
}

const postShape=new T.CylinderGeometry(.68,1,1,8);
function kerbs(){
  const b=new Batch();
  for(const [offset,len,w,turn] of [[14,24,3.54,0],[23,18,3,1]]){
    const k=b.p.length;
    for(const s of sides){
      for(let j=0;j<len;j++){
        const z=offset+j+.5;
        b.block(j%4===0?0x988e81:0x827c76,w*s,.081,z,.199,.139,.986);
        if(j%6!==3)continue;
        b.block(iron,(w-.196)*s,.027,z,.177,.02,.533);
        for(let i=-3;i<=3;i++)b.block(stone,(w-.196)*s,.04,z+.065*i,.171,.013,.013);
      }
      for(const z of (turn?[24,30,36,40]:[16,23,29,35])){
        // Market posts mark the spaces between stalls.
        if(!turn&&s===1&&z===16)continue;
        const x=s*(w+.122);
        const post=postShape;
        b.add(post,iron,x,.46,z,.118,.921,.118);
        b.add(post,brass,x,.806,z,.117,.056,.117);
        b.add(knob,iron,x,.942,z,.105,.123,.105);
        if(turn && z===30 || !turn && z===35){
          b.add(post,iron,x,1.93,z,.071,2.41,.071);
          b.block(iron,x,3.11,z,.346,.079,.346);
          b.block(0xffc67d,x,3.392,z,.249,.506,.249,0,2.37);
          for(const j of sides)for(const u of sides)b.block(iron,x+.132*j,3.405,z+.132*u,.025,.531,.025);
          b.add(post,copper,x,3.722,z,.267,.178,.267);
          b.add(knob,brass,x,3.867,z,.059,.095,.059);
        }
      }
    }
    if(turn)move(b.p,k,0,0,half);
  }
  bicycle(b,29.54,-3.374,.12,0x952723);
  bicycle(b,36.51,3.38,Math.PI-.15,0x16483c);
  bicycle(b,-3.988,29.35,-half,0x354960);
  return finish(b);
}

// The geometry and maps are immutable for each preset. Reuse them on
// quality changes and across React's development remount.
let surface:T.MeshBasicMaterial|undefined;
const streets=new Map<boolean,T.Mesh[]>();
function streetGeometry(low:boolean){
  const cached=streets.get(low);
  if(cached)return cached;
  const material=surface??=facades();
  const meshes=blocks.map(lots=>{
    const b=new Batch(),f=new Panels();
    lots.forEach(l=>lot(b,f,l,!low));
    return [finish(b),f.mesh(material)];
  }).flat().concat([pavilion(),kerbs()]);
  streets.set(low,meshes);
  return meshes;
}
export function Districts({low}:{low:boolean}){
  const meshes=useMemo(()=>streetGeometry(low),[low]);
  return <>
    <LightCue position={[0,3.98,46]} intensity={17} color="#ffbc75" distance={7} />
    <LightCue position={[30,3,-2.85]} intensity={11} color="#ffd39b" distance={6} />
    <LightCue position={[30,3,2.85]} intensity={11} color="#ffd39b" distance={6} />
    {meshes.map((m,i)=><primitive key={i} object={m}/>)}</>;
}
