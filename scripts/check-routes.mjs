// Check pedestrian clearance along segments, not only at waypoints.
import {readFileSync} from 'node:fs';
import {blocks,body,furniture} from '../src/game/blocks.ts';
import {rounds} from '../src/game/routes.ts';
const layout=JSON.parse(readFileSync('public/game/town/layout.json','utf8'));
const walls=[...layout.colliders,...furniture,...blocks.flat().map(body)];
for(const [x,z,w,d] of [[-5.44,-25.89,1.26,.74],[7.32,-19.28,2.31,1.39],[-7.05,-19,2.31,1.39],[9,-28.5,3.42,1.76],[-9,-28.5,3.42,1.76]])walls.push({c:[x,0,z],half:[w,2,d],yaw:0});
const errors=new Set();
rounds.forEach((route,i)=>route.forEach(([x,z],j)=>{
  const [tx,tz]=route[(j+1)%route.length],n=Math.ceil(Math.hypot(tx-x,tz-z)*10);
  for(let k=0;k<=n;k++)for(const {c,half,yaw} of walls){
    const dx=x+(tx-x)*k/n-c[0],dz=z+(tz-z)*k/n-c[2];
    if(Math.abs(dx*Math.cos(yaw)-dz*Math.sin(yaw))<half[0]+.36&&Math.abs(dz*Math.cos(yaw)+dx*Math.sin(yaw))<half[2]+.36)
      errors.add('Walker '+i+' from '+x+','+z+' hits '+c);
  }
}));
// Separating-axis test for each building against old structures and rides.
for(const lot of blocks.flat()){
  const a=body(lot);
  for(const b of layout.colliders.filter(c=>c.half[0]>=1)){
    const radius=(c,t)=>Math.abs(Math.cos(t-c.yaw))*c.half[0]+Math.abs(Math.sin(t-c.yaw))*c.half[2];
    const distance=t=>Math.abs((a.c[0]-b.c[0])*Math.cos(t)-(a.c[2]-b.c[2])*Math.sin(t));
    if(![a.yaw,b.yaw].flatMap(yaw=>[yaw,yaw+Math.PI/2]).some(t=>distance(t)>radius(a,t)+radius(b,t)))
      errors.add(lot.sign+' overlaps structure at '+b.c);
  }
}
if(errors.size)throw Error([...errors].join('\n'));
console.log('Pedestrian routes clear:',rounds.length,'loops,',walls.length,'obstacles.');
