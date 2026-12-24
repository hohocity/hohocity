// Regenerate after replacing a character. The distance LOD shares all the
// original rig, textures and vertex attributes. Ship only a second index.
import {NodeIO} from '@gltf-transform/core';
import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import {MeshoptDecoder,MeshoptSimplifier} from 'meshoptimizer';
import {writeFileSync} from 'node:fs';
await Promise.all([MeshoptDecoder.ready,MeshoptSimplifier.ready]);
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder':MeshoptDecoder});
import roles from '../src/game/cast.json' with {type:'json'};
const chunks=[];
for(const name of roles){
 const doc=await io.read('public/game/chars/'+name+'.glb');
 const parts=doc.getRoot().listMeshes().flatMap(m=>m.listPrimitives());
 if(parts.length!==1) throw Error('Expected one skinned mesh per role');
 const p=parts[0],a=p.getAttribute('POSITION'),pos=new Float32Array(a.getCount()*3),v=[];
 if(a.getCount()>65535)throw Error(name+' exceeds 16-bit indexing');
 for(let i=0;i<a.getCount();i++)pos.set(a.getElement(i,v),i*3);
 const idx=Uint32Array.from(p.getIndices().getArray());
 // A few people have separate UV islands on nearly every fold.
 // Preserve material seams where possible. Allow collapsing tiny islands
 // in the distance while bounding screen-space error by position.
 let [reduced]=MeshoptSimplifier.simplify(idx,pos,3,3*Math.min(4800,Math.round(idx.length/15)),.009,['Prune']);
 if(reduced.length>18000)[reduced]=MeshoptSimplifier.simplify(idx,pos,3,3*5200,.009,['Prune','Permissive']);
 console.log(name,a.getCount(),idx.length/3,reduced.length/3);
 chunks.push(Buffer.from(new Uint32Array([a.getCount(),idx.length,reduced.length]).buffer),Buffer.from(new Uint16Array(reduced).buffer));
}
writeFileSync('public/game/chars/distance.bin',Buffer.concat(chunks));
