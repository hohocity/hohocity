import {readFileSync, readdirSync, statSync} from "node:fs";
import assert from "node:assert/strict";
function glb(asset){
  const b=readFileSync('public/game/'+asset+'.glb');
  assert.equal(b.toString('ascii',0,4),'glTF',asset);
  assert.equal(b.readUInt32LE(8),b.length,asset);
  return JSON.parse(b.subarray(20,20+b.readUInt32LE(12)));
}
for (const name of ["public/game/town/bays.webp","public/ph/tex/old_sandstone_02.webp","public/ph/tex/roof_slates_02.webp"]){
 const data=readFileSync(name);
 assert.equal(data.toString('ascii',8,12),"WEBP",name);
 assert.ok(data.length>10000&&data.length<1200000,name);
}
const manifest=JSON.parse(readFileSync("public/audio/manifest.json"));
const audio=new Set(JSON.stringify(manifest).match(/[\w-]+\.mp3/g));
for(const name of audio)assert.ok(statSync('public/audio/'+name).size>0,name);
const source=readdirSync("src/game").filter(n=>/tsx?$/.test(n)).map(n=>readFileSync('src/game/'+n,'utf8')).join('\n');
for(const [,f] of source.matchAll(/\bsfx\("([^"]+)"/g))assert.ok(manifest.sfx[f]?.length,f);
const anims=glb("anims").animations.map(a=>a.name);
import {GLTFLoader} from "three/examples/jsm/loaders/GLTFLoader.js";
import {skateCycle} from "../src/game/skate.ts";
const lib=await new GLTFLoader().parseAsync(Uint8Array.from(readFileSync("public/game/anims.glb")).buffer,"");
const walk=lib.animations.find(a=>a.name==="Walk_Loop");
const skate=skateCycle(walk);
assert.ok(skate.validate()&&skate.duration===walk.duration);
assert.notDeepEqual(skate.tracks.find(t=>t.name==="thigh_l.quaternion").values,walk.tracks.find(t=>t.name==="thigh_l.quaternion").values);
anims.push(skate.name);
const clips=new Set(Array.from(source.matchAll(/"([A-Z]\w*(?:_Loop|_Land|_Start)|OverhandThrow|Chest_Open|Hit_Knockback|PickUp_Table|Yes|Interact)"/g),m=>m[1]));
for(const name of clips)assert.ok(anims.includes(name),name);
const stream=readFileSync('public/game/chars/distance.bin');
let offset=0;
import cast from '../src/game/cast.json' with {type:'json'};
const gait=JSON.parse(readFileSync('src/game/gait.json','utf8'));
assert.deepEqual(Object.keys(gait),cast,'Run node scripts/gait.mjs after editing the cast');
for(const player of ['man','woman','man2','tailor']){
 const data=readFileSync('public/game/portraits/'+player+'.webp');
 assert.equal(data.toString('ascii',8,12),'WEBP',player+' portrait');
}
for(const name of cast){
 for(const clip of ['Walk_Loop','Walk_Formal_Loop','Walk_Carry_Loop','Jog_Fwd_Loop','Sprint_Loop']){
   const v=gait[name][clip];
   assert.ok(Number.isFinite(v)&&v>.2&&v<12,name+' invalid stance speed '+clip);
 }
 const json=glb('chars/'+name),p=json.meshes[0].primitives[0];
 const vertices=json.accessors[p.attributes.POSITION].count;
 assert.equal(stream.readUInt32LE(offset),vertices,name);
 assert.equal(stream.readUInt32LE(offset+4),json.accessors[p.indices].count,name);
 const count=stream.readUInt32LE(offset+8);
 assert.ok(count>0&&count%3===0&&count<=18000,name+' distant model exceeds 6000 triangles');
 offset+=12;
 for(let j=0;j<count;j++,offset+=2)assert.ok(stream.readUInt16LE(offset)<vertices,name);
}
assert.equal(stream.length,offset);
for(const name of readdirSync("public/game/chars").filter(n=>n.endsWith('.glb'))){
 const model=glb("chars/"+name.slice(0,-4));
 if(name!=="reindeer.glb")for(const bone of ['hand_l','hand_r','middle_01_r','middle_01_l','spine_01'])assert.ok(model.nodes.some(n=>n.name===bone),name+' '+bone);
}
const props=glb('town/props');
for(const [,name] of source.matchAll(/useProp\("([^"]+)"/g))assert.ok(props.nodes.some(n=>n.name==="prop_"+name),name);
const town=glb('town/town');
for(const mesh of town.meshes)for(const p of mesh.primitives){
  assert.ok((mesh.name==='deco'?'COLOR_1':'TEXCOORD_1') in p.attributes,mesh.name);
}
console.log({audio:audio.size,clips:clips.size,props:props.nodes.length,plotMaterials:town.materials.filter(m=>m.name.startsWith("M_plotwin")).length});
