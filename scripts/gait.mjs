// Measure in-place stance speed from the retargeted skeleton. Run after
// cast.mjs and lod.mjs to match playback to the actual length of each leg.
import {NodeIO} from '@gltf-transform/core';
import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import {MeshoptDecoder} from 'meshoptimizer';
import {Vector3,QuaternionKeyframeTrack,VectorKeyframeTrack} from 'three';
import {writeFileSync} from 'node:fs';
import roles from '../src/game/cast.json' with {type:'json'};
await MeshoptDecoder.ready;
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder':MeshoptDecoder});
const animations=(await io.read('public/game/anims.glb')).getRoot().listAnimations();
const clips=['Walk_Loop','Walk_Formal_Loop','Walk_Carry_Loop','Jog_Fwd_Loop','Sprint_Loop'];
const output={};
for(const name of roles){
 const root=(await io.read('public/game/chars/'+name+'.glb')).getRoot();
 const bones=Object.fromEntries(root.listNodes().map(n=>[n.getName(),n]));
 const read=bone=>new Vector3(...bones[bone].getWorldTranslation());
 const gait={};
 for(const key of clips){
   const anim=animations.find(a=>a.getName()===key);
   const tracks=anim.listChannels().filter(c=>bones[c.getTargetNode().getName()]&&(c.getTargetPath()==='rotation'||c.getTargetNode().getName()==='pelvis'&&c.getTargetPath()==='translation'));
   const functions=tracks.map(c=>{
     const b=bones[c.getTargetNode().getName()],s=c.getSampler();
     const rotate=c.getTargetPath()==='rotation';
     const Track=rotate?QuaternionKeyframeTrack:VectorKeyframeTrack;
     const interp=new Track('gait',s.getInput().getArray(),s.getOutput().getArray()).createInterpolant();
     return time=>{
       const value=Array.from(interp.evaluate(time));
       if(rotate)b.setRotation(value);else b.setTranslation(value);
     };
   });
   const duration=Math.max(...tracks.map(c=>c.getSampler().getInput().getMax([])[0]));
   const t=Array.from({length:49},(_,i)=>i*duration/48);
   const frames=[];
   for(const time of t){
     for(const sample of functions)sample(time);
     frames.push(read('ball_l'));
   }
   const speeds=[];
   const floor=Math.min(...frames.map(f=>f.y));
   for(let i=1;i<t.length;i++){
     const a=frames[i-1],b=frames[i];
     if(Math.min(a.y,b.y)<floor+.058&&a.z>b.z)speeds.push((a.z-b.z)/(t[i]-t[i-1]));
   }
   speeds.sort((a,b)=>a-b);
   const speed=speeds[Math.floor(speeds.length/2)];
   if(!Number.isFinite(speed)||speed<.15)throw Error(name+' '+key);
   gait[key]=Math.round(speed*100)/100;
   if(process.env.TRACE&&name===process.env.TRACE)console.log(key,frames.filter((_,i)=>!(i%3)).map(f=>[f.y.toFixed(2),f.z.toFixed(2)]).join(' '));
 }
 console.log(name,Object.values(gait).join(' '));output[name]=gait;
}
writeFileSync('src/game/gait.json',JSON.stringify(output,null,2)+'\n');
