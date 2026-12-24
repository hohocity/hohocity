import {LANDMARKS,COLLIDERS,LAKE,STREETS,STALLS,MAP,PINES} from "./world";
type Pen=CanvasRenderingContext2D;
const radius=MAP, scale=8;
let sheet:HTMLCanvasElement|undefined;
function drawSheet(){
  const c=document.createElement("canvas");
  c.width=c.height=radius*2*scale;
  const g=c.getContext("2d",{willReadFrequently:true})!;
  g.translate(c.width/2,c.height/2);g.scale(scale,scale);
  g.fillStyle="#122931";g.fillRect(-radius,-radius,radius*2,radius*2);
  g.strokeStyle="#2a3b42";g.lineWidth=.11;
  for(let x=-70;x<=70;x+=10){g.beginPath();g.moveTo(x,-72);g.lineTo(x,72);g.moveTo(-72,x);g.lineTo(72,x);g.stroke()}
  for(const p of PINES){
    g.fillStyle="#254d43";g.beginPath();g.arc(p.x,p.z,1.38,0,Math.PI*2);g.fill();
    g.fillStyle="#426658";g.beginPath();g.arc(p.x-.29,p.z-.32,.76,0,Math.PI*2);g.fill();
  }
  g.fillStyle="#305769";g.strokeStyle="#67929c";g.lineWidth=.5;g.beginPath();g.ellipse(LAKE.x,LAKE.z,LAKE.rx,LAKE.rz,0,0,Math.PI*2);g.fill();g.stroke();
  g.lineCap="round";g.lineJoin="round";
  for(const s of STREETS){
    g.beginPath();
    s.pts.forEach(([x,z],i)=>i?g.lineTo(x,z):g.moveTo(x,z));
    g.strokeStyle="#688081";g.lineWidth=s.w+.48;g.stroke();
    g.strokeStyle="#405357";g.lineWidth=s.w;g.stroke();
  }
  g.fillStyle="#405357";g.beginPath();g.arc(0,0,15,0,Math.PI*2);g.fill();
  g.strokeStyle="#8c9585";g.lineWidth=.35;g.beginPath();g.arc(0,0,11,0,Math.PI*2);g.stroke();
  g.strokeStyle="#bd9265";g.lineWidth=2.3;g.setLineDash([.44,.64]);g.beginPath();g.moveTo(-20,-28.5);g.lineTo(20,-28.5);g.stroke();g.setLineDash([]);
  g.beginPath();g.arc(0,0,70,0,Math.PI*2);g.lineWidth=1.4;g.strokeStyle="#b7905a";g.setLineDash([.32,.59]);g.stroke();g.setLineDash([]);
  for(const z of [-29.1,-27.9]){g.fillStyle="#d7b778";g.fillRect(-20,z,40,.22)}
  function roof(x:number,z:number,yaw:number,w:number,d:number,tint:string){
    g.save();g.translate(x,z);g.rotate(-yaw);
    g.fillStyle="#091a21";g.fillRect(-w+.32,-d+.52,w*2,d*2);
    g.fillStyle=tint;g.fillRect(-w,-d,w*2,d*2);
    g.fillStyle="#121c316b";g.fillRect(-w,0,w*2,d);
    g.strokeStyle="#d0c3a0a0";g.lineWidth=.14;g.strokeRect(-w,-d,w*2,d*2);
    g.beginPath();g.moveTo(-w,0);g.lineTo(w,0);g.stroke();g.restore();
  }
  for(const {c:[x,y,z],half:[w,h,d],yaw} of COLLIDERS){
    if(h<.75||w<.7||d<.7||w>10||d>10||y>10||Math.hypot(x,z)<5)continue;
    roof(x,z,yaw,w,d,"#827368");
  }
  for(const s of STALLS)roof(s.x,s.z,s.yaw,1.62,1.25,"#cc815c");
  roof(-6.65,-18.8,.32,3.25,2.12,"#e4b367");roof(7.3,-19,-.34,2.82,1.99,"#c76749");
  roof(0,64.6,0,4.5,2.8,"#bd9658");roof(0,46,0,5,3,"#bf5d50");
  return c;
}
export const labels:Record<string,[string,string,number,number]>={
  depot:["SACK Exchange","◈",-25,-18],rail:["Express","▥",-20,-33],furnace:["Forge","♨",22,-22],
  tree:["Tree","▲",-10,4],factory:["Toy factory","⚙",13,-40],port:["Fly the sleigh","✦",0,-11],loop:["Aurora tickets","▥",4,-28],terminal:["Aurora Station","▥",0,69],
  stable:["Ride a stag","♞",-42,-30],cave:["Cave","◆",-58,26],workshop:["Workshop","⚒",-28,12],
  post:["Courier","✉",30,-13],bell:["Chimes","♫",-19,-8],lake:["Ice slalom","❄",41,29],
  sled:["Sled racing","➤",-47,-7],hill:["Holder Hill","⌂",46,46],market:["Market Lane","▥",0,18],
  shop:["Sack pavilion","◈",0,54],carnival:["Ride the wheel","☸",43,0],arena:["Snowball arena","✣",-36,38]
};
function caption(g:Pen,title:string,x:number,y:number,featured=false){
  g.font="bold 15px Arial";g.textAlign="center";g.textBaseline="middle";
  const w=g.measureText(title).width+16;
  g.fillStyle=featured?"#f4cf88":"#0d1d26ee";g.beginPath();g.roundRect(x-w/2,y-12,w,24,5);g.fill();
  g.fillStyle=featured?"#192a2b":"#f8ebcf";g.fillText(title,x,y+1);
}
export function atlas(g:Pen,big:boolean,zoom:number,rotation:number,inside:boolean){
  if(inside){
    g.fillStyle="#284444";g.fillRect(-10,191,20,18);g.fillStyle="#844041";g.fillRect(-2,199,4,10);
    for(const [text,x,z] of [["Trade",-4.6,197],["Create",4.6,197],["Pack",0,200],["Exit",0,208]] as const){
      g.save();g.translate(x,z);g.rotate(-rotation);g.scale(1/zoom,1/zoom);caption(g,text,0,0,text==="Trade");g.restore();
    }
    return;
  }
  sheet??=drawSheet();
  g.drawImage(sheet,-radius,-radius,radius*2,radius*2);
  if(big){
    g.save();g.scale(1/zoom,1/zoom);g.strokeStyle="#ccbc91";g.lineWidth=1;
    for(const l of LANDMARKS){
      const [,,x,z]=labels[l.id];g.beginPath();g.moveTo(l.x*zoom,l.z*zoom);g.lineTo(x*zoom,z*zoom);g.stroke();
    }
    g.fillStyle="#eac488";g.font="22px Georgia";g.fillText("N O R T H   P O L E",-366,-351);
    g.font="14px Arial";g.fillText("N  ↑",330,-353);g.restore();
  }
  for(const l of LANDMARKS){
    const [,symbol]=labels[l.id],special=l.id==="depot"||l.id==="shop",r=special?14:10;
    g.save();g.translate(l.x,l.z);g.rotate(-rotation);g.scale(1/zoom,1/zoom);
    if(l.id==="depot"){
      // The exchange breathes, so the eye lands on it first.
      const beat=(performance.now()/1700)%1;
      g.strokeStyle="rgba(255,208,128,"+(1-beat)*.95+")";g.lineWidth=2.4;g.beginPath();g.arc(0,0,r+beat*17,0,Math.PI*2);g.stroke();
    }
    g.fillStyle=l.id==="depot"?"#c0303f":special?"#a62c39":"#13262b";g.strokeStyle=special?"#ffd690":"#c0a075";g.lineWidth=1.6;
    g.beginPath();g.arc(0,0,r,0,Math.PI*2);g.fill();g.stroke();g.fillStyle="#ffdb99";
    g.font="bold "+(r+3)+"px Segoe UI Symbol, sans-serif";g.textAlign="center";g.textBaseline="middle";g.fillText(symbol,0,0);
    if(!big&&(l.id==="loop"||l.id==="terminal")){g.font="bold 12px Arial";g.fillText("TRAIN",0,-16)}
    if(special&&!big){g.font="bold 11px Arial";g.fillText(l.id==="depot"?"TRADE":"SACK",0,21)}
    g.restore();
  }
  if(big){
    g.save();g.scale(1/zoom,1/zoom);
    for(const [id,[text,,x,z]] of Object.entries(labels))caption(g,text,x*zoom,z*zoom,id==="depot"||id==="shop"||id==="terminal");
    g.restore();
  }
}
