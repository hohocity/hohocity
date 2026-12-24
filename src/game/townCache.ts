// Keep one verified copy of the large town even when the HTTP cache
// declines to store a file this large. Never make storage a prerequisite.
import {asset,lean} from "./device";
import {boot} from "./boot";
declare const __TOWN_HASH__:string,__TOWN_LITE_HASH__:string;
const HASH=lean?__TOWN_LITE_HASH__:__TOWN_HASH__;
let model:Promise<string>|undefined;
const path=asset("/game/town/town.glb");
async function load(){
  if(import.meta.env.DEV||!globalThis.isSecureContext||!globalThis.caches)return path;
  const url=path+"?v="+HASH;
  try{
    const storage=await caches.open("hohocity-town");
    const saved=await storage.match(url);
    const response=saved??await fetch(url);
    if(saved)boot.loaded(path);
    if(!response.ok)return url;
    const bytes=await response.arrayBuffer();
    const digest=await crypto.subtle.digest("SHA-256",bytes);
    const hex=Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,"0")).join("");
    if(hex!==HASH){
      await storage.delete(url);
      return url;
    }
    const blob=new Blob([bytes],{type:"model/gltf-binary"});
    if(!saved){
      void storage.put(url,new Response(blob)).then(async()=>{
        for(const req of await storage.keys())if(req.url!==new URL(url,location.href).href)await storage.delete(req);
      }).catch(()=>{});
    }
    // Retain one object URL for useGLTF, released by the browser on unload.
    return URL.createObjectURL(blob);
  }catch{return url}
}
export const townModel=()=>model??=load();
