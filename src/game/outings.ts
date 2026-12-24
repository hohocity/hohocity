import {Vector3} from "three";
import {banner,live,setHud,hud} from "./state";
import {sfx} from "./audio";
import {height} from "./world";
export const tours=[
  ["stag","Reindeer trail",-21,-21,"Ride through six gates. Steer with movement controls."],
  ["wheel","Ferris wheel",43,-4,"Step aboard the lowest gondola and look around."],
  ["flight","Sleigh mail",-2.4,-16.3,"Fly over town. Press Use as each rooftop passes below."],
  ["loop","Aurora Line",3.2,-21.2,"Board at City Loop tickets in the plaza or Aurora Station on the south rim. Drag to look around."],
  ["forge","Temper the steel",10,-14,"Strike three times when the heat reaches 80–95%."],
  ["ice","Ice slalom",22,29,"Glide through eight gates. Turn early to control your drift."],
  ["bells","Tower chimes",-12,-16,"Memorise the bell pattern. Move left, forward or right to play it."],
  ["lights","Lamplighter",0,14,"Throw snowballs at five moving lanterns before time runs out."],
  ["post","Express courier",14,-13,"Carry the parcel to Market Lane, then the shop and the exchange."],
  ["lens","Night photographer",0,-18,"Frame the clock, the chimney and the tree from the plaza."],
  ["cache","Lost freight",-3,-22,"Follow the distance signal and recover the hidden dispatch."],
] as const;
export const stationTour=["loop","Aurora Station",0,63,"South entrance"] as const;
export type Tour=typeof tours[number]|typeof stationTour;
export type Point=[number,number];
export const outings={
  festive:false,id:"" as Tour[0]|"",time:0,start:0,score:0,lives:3,index:0,pressed:false,
  prompt:"",points:[] as Point[],hint:"",saved:"",pulse:0,pattern:[] as number[],held:false,
  wheel:Array.from({length:12},()=>({p:[0,0,0] as [number,number,number],yaw:-2.42})),seat:0,
  target:new Vector3(),aim:new Vector3(),beacon:new Vector3(),ride:new Vector3(),yaw:0,speed:0,
  exterior:false,guide:null as {name:string;radius:number}|null
};
const a=outings;
export function best(id:string){try{return localStorage.getItem("np.best."+id)??""}catch{return ""}}
export function guide(t:Tour){
  navigate(t[1],t[2],t[3]);
}
export function navigate(name:string,x:number,z:number,radius=2.2){
  a.guide={name,radius};
  a.beacon.set(x,height(x,z),z);
  live.markers.set("waypoint",{x,z,kind:"waypoint"});
  setHud({quest:name+" · Follow the purple route to the beacon."});
}
export function startTour(t:Tour,festive=false){
  if(a.id||live.rail.riding)return;
  a.guide=null;live.markers.delete("waypoint");
  a.id=t[0];a.festive=festive;
  if(festive||a.id==="lights")live.warp={x:t[2],z:t[3],yaw:a.id==="lights"?Math.PI:a.id==="ice"?-2.4:a.id==="stag"?-2.36:0};
  a.start=performance.now();a.time=0;a.index=0;a.score=0;a.lives=3;
  a.pressed=false;a.held=false;a.pulse=0;a.hint="";a.saved=hud().quest;
  a.pattern=Array.from({length:festive?7:5},()=>Math.floor(Math.random()*3));
  a.prompt=a.id==="wheel"?"Leave gondola":"";a.speed=0;
  a.seat=a.wheel.reduce((lo,s,i)=>s.p[1]<a.wheel[lo].p[1]?i:lo,0);
  a.ride.copy(live.player);a.exterior=a.id==="wheel";
  const phase=Math.random()*Math.PI*2;
  switch(a.id){
    case "stag":a.points=[[-15,-15],[-9,-9],[-9,3],[-5,12],[5,10],[12,1]];break;
    case "ice":a.points=Array.from({length:festive?12:8},(_,i)=>[30-8*Math.cos((i+1)*Math.PI/4),30+4.3*Math.sin((i+1)*Math.PI/4)]);break;
    case "post":a.points=[[2,20],[-1,39],[-6,-15]];break;
    case "cache":a.points=[[Math.cos(phase)*10,Math.sin(phase)*10]];break;
    case "lens":a.points=[[-6.63,-18.14],[8.91,-20.78],[0,0]];break;
    default:a.points=[];
  }
  if(festive&&a.id==="stag")a.points.push([11,-9],[4,-13],[-5,-12],[-15,-15]);
  sfx(a.id==="flight"?"sleigh":"bell",36);
  setHud({quest:festive?"Advent · "+t[1]:t[1]+" · "+t[4]});
}
export function endTour(won=false,note=""){
  const title=tours.find(t=>t[0]===a.id)?.[1]??"";
  if(won){
    const result=Math.round(a.time*10)/10;
    const recordId=(a.festive?"advent26.":"")+a.id;
    const key="np.best."+recordId;
    const record=Number(best(recordId))||Infinity;
    const scored=a.id==="flight";
    if(scored?a.score>Number(best(recordId)):result<record){
      try{localStorage.setItem(key,String(scored?a.score:result))}catch{}
    }
    banner(title,scored?a.score+" of 5 deliveries · Best "+best(recordId):result+" s · Personal best "+best(recordId)+" s");
    sfx("unwrap",30);
  }else if(note)banner(title,note);
  live.targets.delete("lantern");live.markers.delete("tour");
  a.id="";a.prompt="";a.points=[];a.guide=null;
  setHud({quest:"Open Menu → Activities to pick a route and track your records."});
}
export function useTour(){
  if(["forge","flight","lens","cache"].includes(a.id))a.pressed=true;
  else if(a.id==="wheel"||a.id==="loop")endTour();
}
