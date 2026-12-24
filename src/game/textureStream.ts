import {Texture} from "three";
import {asset} from "./device";

// Texture memory. A decoded 2K image is 16 MB, and the browser keeps that copy next to the one on the GPU until told
// otherwise. Each image here is decoded once, shared by every texture that shows it, dropped after its upload and
// decoded again from its small compressed original if the GPU context is ever lost.
type Entry={source:Texture["source"];textures:Set<Texture>;done:Set<string>;read:()=>Promise<Picture>;held:boolean;busy:Promise<void>|null};
const entries=new Map<Texture["source"],Entry>();

/** the parameters that make three.js upload a separate copy of the same image */
const variant=(t:Texture)=>[t.wrapS,t.wrapT,t.magFilter,t.minFilter,t.anisotropy,t.format,t.type,t.generateMipmaps,t.flipY,t.premultiplyAlpha,t.colorSpace].join();
function release(e:Entry){
  if(!e.held)return;
  for(const t of e.textures)if(!e.done.has(variant(t)))return;
  const image=e.source.data as Picture|null;
  // Leave the size behind. A second texture of this image that first appears later then finds the copy already on
  // the GPU. With no data at all three.js would skip it and draw black.
  e.held=false;e.source.data=image&&{width:image.width,height:image.height};
  if(image&&"close" in image)image.close();
}
function watch(e:Entry,t:Texture){
  e.textures.add(t);
  // Wait a frame. Another material may upload its own copy in the same pass.
  t.onUpdate=()=>{e.done.add(variant(t));setTimeout(()=>release(e),250)};
}
function decode(e:Entry){
  return e.busy??=(async()=>{
    for(let tries=0;;tries++){
      try{
        const image=await e.read();
        e.source.data=image;e.held=true;e.done.clear();
        for(const t of e.textures)t.needsUpdate=true;
        return;
      }catch(err){
        if(tries>=4){console.warn("Texture unavailable",err);return}
        await new Promise(r=>setTimeout(r,500*2**tries));
      }
    }
  })().finally(()=>{e.busy=null});
}
type Picture=ImageBitmap|HTMLImageElement;
async function bitmap(blob:Blob,flip:boolean):Promise<Picture>{
  try{return await createImageBitmap(blob,{imageOrientation:flip?"flipY":"from-image",premultiplyAlpha:"none",colorSpaceConversion:"none"})}
  catch{
    // Older Safari has no such options. A plain image follows the texture's own flipY.
    const image=new Image(),url=URL.createObjectURL(blob);
    image.src=url;
    try{await image.decode()}finally{URL.revokeObjectURL(url)}
    return image;
  }
}

// Decode away from the render loop. UV orientation is fixed at bitmap
// creation because WebGL ignores UNPACK_FLIP_Y for ImageBitmap sources.
const files=new Map<string,Entry>();
function file(path:string,flip:boolean){
  const key=Number(flip)+path;
  let e=files.get(key);
  if(!e){
    const url=asset(path),source=new Texture().source;
    e={source,textures:new Set(),done:new Set(),held:false,busy:null,read:async()=>{
      const r=await fetch(url);if(!r.ok)throw Error(url);
      return bitmap(await r.blob(),flip);
    }};
    files.set(key,e);entries.set(source,e);void decode(e);
  }
  return e;
}
export function streamTexture(path:string,flip=true){
  const t=new Texture(),e=file(path,flip);
  t.source=e.source;watch(e,t);
  if(e.held)t.needsUpdate=true;
  else if(!e.busy)void decode(e);
  return t;
}
/** hand over a model's texture: blob is its compressed image from the file */
export function adopt(textures:Texture[],blob:Blob){
  const source=textures[0].source;
  if(entries.has(source))return;
  const e:Entry={source,textures:new Set(),done:new Set(),held:true,busy:null,read:()=>bitmap(blob,false)};
  entries.set(source,e);
  for(const t of textures)watch(e,t);
}
/** a model image that nothing on screen reads */
export function discard(t:Texture|null|undefined){
  const e=t&&entries.get(t.source);
  if(!e)return;
  entries.delete(e.source);
  const image=e.source.data as ImageBitmap|null;
  e.source.data=null;
  if(image&&"close" in image)image.close();
}
/** ask for images before any surface needs them */
export function fetchImages(paths:string[]){for(const path of paths)file(path,!/\/lm_/.test(path))}
/** images decoded and waiting for their first upload */
export function decoded(){return Promise.all(Array.from(entries.values(),e=>e.busy))}
export function pending(){return Array.from(entries.values()).filter(e=>e.held).flatMap(e=>Array.from(e.textures).filter(t=>!e.done.has(variant(t))))}
/** bring back every dropped image, for a new or restored GPU context */
export async function revive(){
  // Uploads made before the loss no longer count. A pending release must not drop an image now.
  for(const e of entries.values())e.done.clear();
  const waiting=Array.from(entries.values()).filter(e=>!e.held);
  // The new context holds no copy to share, so a size alone must not pass for an image.
  for(const e of waiting)if(!e.busy)e.source.data=null;
  // Four at a time keeps the decoder's peak low on phones.
  await Promise.all([0,1,2,3].map(async()=>{for(let e;e=waiting.pop();)await decode(e)}));
}
