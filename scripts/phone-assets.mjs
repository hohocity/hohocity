// Phone copies of the textures: public/game/lite and public/ph/lite. Run after changing a model, light map or tile.
//   node scripts/phone-assets.mjs
// Only the images are resampled. Geometry, rigs and baked light are copied byte for byte, so the distance index
// (chars/distance.bin) and the vertex checks still match. src/game/device.ts decides who gets this set.
import {mkdirSync,readFileSync,readdirSync,writeFileSync} from "node:fs";
import {dirname} from "node:path";
import sharp from "sharp";

const pad=n=>(4-n%4)%4;
async function shrink(bytes,size,normal=false){
  const img=sharp(bytes),{width,height}=await img.metadata();
  if(Math.max(width,height)<=size)return null;
  const s=size/Math.max(width,height);
  return img.resize(Math.round(width*s),Math.round(height*s),{kernel:"lanczos3"})
    .webp({quality:normal?92:88,smartSubsample:true,effort:6}).toBuffer();
}
/** rewrite a GLB's images, keep every other buffer view as it is */
async function glb(from,to,limit){
  const file=readFileSync(from),n=file.readUInt32LE(12);
  const json=JSON.parse(file.subarray(20,20+n).toString("utf8")),bin=file.subarray(28+n);
  const role=new Map(),src=t=>{const x=json.textures[t.index];return x.extensions?.EXT_texture_webp?.source??x.source};
  for(const m of json.materials??[]){
    const p=m.pbrMetallicRoughness??{};
    for(const [k,t] of [["mr",p.metallicRoughnessTexture],["mr",m.occlusionTexture],["normal",m.normalTexture],["base",m.emissiveTexture],["base",p.baseColorTexture]])if(t)role.set(src(t),k);
  }
  const swap=new Map();
  for(const [i,im] of (json.images??[]).entries()){
    const v=json.bufferViews[im.bufferView],raw=bin.subarray(v.byteOffset??0,(v.byteOffset??0)+v.byteLength);
    const kind=role.get(i)??"mr",out=await shrink(raw,limit[kind],kind==="normal");
    if(out){swap.set(im.bufferView,out);im.mimeType="image/webp"}
  }
  const parts=[];let at=0;
  const put=b=>{const start=at;parts.push(b,Buffer.alloc(pad(b.length)));at+=b.length+pad(b.length);return start};
  json.bufferViews.forEach((v,i)=>{
    const packed=v.extensions?.EXT_meshopt_compression;
    if(packed){const o=packed.byteOffset??0;packed.byteOffset=put(bin.subarray(o,o+packed.byteLength));return}
    const o=v.byteOffset??0,b=swap.get(i)??bin.subarray(o,o+v.byteLength);
    v.byteOffset=put(b);v.byteLength=b.length;
  });
  json.buffers[0].byteLength=at;
  let head=Buffer.from(JSON.stringify(json));head=Buffer.concat([head,Buffer.alloc(pad(head.length),32)]);
  const top=Buffer.alloc(20);top.write("glTF");top.writeUInt32LE(2,4);top.writeUInt32LE(28+head.length+at,8);top.writeUInt32LE(head.length,12);top.write("JSON",16);
  const mid=Buffer.alloc(8);mid.writeUInt32LE(at,0);mid.write("BIN\0",4);
  mkdirSync(dirname(to),{recursive:true});writeFileSync(to,Buffer.concat([top,head,mid,...parts]));
  console.log(to,(file.length/1048576).toFixed(2)+" MB >",((28+head.length+at)/1048576).toFixed(2)+" MB");
}
async function image(from,to,size,normal){
  const raw=readFileSync(from),out=await shrink(raw,size,normal)??raw;
  mkdirSync(dirname(to),{recursive:true});writeFileSync(to,out);
}
const G="public/game/",L="public/game/lite/";
const cast=readdirSync(G+"chars").filter(f=>f.endsWith(".glb")&&!f.startsWith("reindeer"));
await Promise.all([
  ...cast.map(f=>glb(G+"chars/"+f,L+"chars/"+f,{base:1024,normal:512,mr:512})),
  glb(G+"velvet-sack.glb",L+"velvet-sack.glb",{base:512,normal:512,mr:256}),
  // The town shader reads colour and relief. Roughness is unused.
  glb(G+"town/town.glb",L+"town/town.glb",{base:1024,normal:512,mr:4}),
  ...["day","night"].flatMap(k=>[image(G+`town/lm_core_${k}.webp`,L+`town/lm_core_${k}.webp`,2560),image(G+`town/lm_ground_${k}.webp`,L+`town/lm_ground_${k}.webp`,2048)]),
  image(G+"town/bays.webp",L+"town/bays.webp",1536),
  ...["snow_nor_gl","snow_diff","cobble_diff","cobble_nor_gl","brick_diff","brick_nor_gl","planks_diff","roof_slates_02","old_sandstone_02"]
    .map(n=>image(`public/ph/tex/${n}.webp`,`public/ph/lite/${n}.webp`,1024,n.includes("nor"))),
]);
