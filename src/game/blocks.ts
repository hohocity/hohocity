// A row's origin is the middle of its street-facing wall. Depth goes
// away from the kerb. Keep this independent of Three for layout tests.
export type Lot = { x:number; z:number; yaw:number; width:number; depth:number; floors:number; style:number; sign:string };
const E=Math.PI/2,W=-E,N=Math.PI;
const row=(x:number,z:number,yaw:number,depth:number,plots:[number,number,number,string][])=>{
  let start=-plots.reduce((sum,a)=>sum+a[0],0)/2;
  return plots.map(([width,floors,style,sign])=>{
    const shift=start+width/2;start+=width;
    const recess=style%3*.155;
    return {x:x+shift*Math.cos(yaw)-recess*Math.sin(yaw),z:z-shift*Math.sin(yaw)-recess*Math.cos(yaw),yaw,width,depth,floors,style,sign};
  });
};
export const blocks=[
  row(-8.29,26.75,E,5.8,[[5.65,4,0,"GOLDSMITHS"],[6.3,3,1,"CANDLES"],[5.35,4,2,"THE FIR"]]),
  row(8.28,30.61,W,4.97,[[5.22,3,0,"WOOLLENS"],[6.04,4,1,"TINKER & CO"]]),
  row(-7.87,44.29,E,5.27,[[5.7,3,2,"SPICE"]]),
  // Set back from the pavilion so players can circle the Sack Shop.
  row(0,50.95,N,5.2,[[7.55,3,0,"CHOCOLAT"],[11.3,4,1,"MONTRA  •  PARCEL HALL"],[7.55,3,2,"THE WINTER POST"]]),
  row(32,-4.38,0,5.6,[[4.32,3,1,"ATLAS BOOKS"],[4.61,4,0,"THE ROYAL"],[4.32,3,2,"HATTERS"]]),
  row(26.75,4.86,N,5.3,[[6,3,0,"THE BELL INN"]]),
  // Boardwalk and the terraces outside the arena. Keep the ski run,
  // skating oval, hill plots and the railway clear.
  row(49.25,12,W,5,[[6,3,0,"CAFÉ NORD"],[6,4,1,"MUSIC HALL"],[6,3,2,"WATCHES"]]),
  row(-17.9,32,W,5.3,[[6.1,3,2,"SKATES"],[6,3,0,"THE STAG"],[6,4,1,"OUTFITTERS"]]),
  row(-30,39.7,N,5.5,[[6,3,1,"TROPHIES"],[7,4,0,"GRAND HOTEL"],[6,3,2,"WOODS & SON"]]),
];
// Collision shapes for the cast-iron posts and pavilion columns.
export const furniture:{c:[number,number,number];half:[number,number,number];yaw:number}[]=[];
function post(x:number,z:number,r:number,h:number){
  furniture.push({c:[x,h/2,z],half:[r,h/2,r],yaw:0});
}
for(let i=0;i<8;i++){
  const t=i*Math.PI/4+Math.PI/8;
  post(Math.cos(t)*4.4,46+Math.sin(t)*4.4,.28,4.55);
}
for(const side of [-1,1]){
  for(const z of [16,23,29,35])if(side!==1||z!==16)post(3.662*side,z,.12,z===35?3.88:1);
  for(const x of [24,30,36,40])post(x,3.122*side,.12,x===30?3.88:1);
}
export function body(l:Lot){
  return {c:[l.x-Math.sin(l.yaw)*l.depth/2,l.floors*1.52,l.z-Math.cos(l.yaw)*l.depth/2] as [number,number,number],
    half:[l.width/2,l.floors*1.52+1,l.depth/2+.25] as [number,number,number],yaw:l.yaw};
}
