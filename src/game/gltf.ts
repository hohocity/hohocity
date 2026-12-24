import {useGLTF as load} from "@react-three/drei";
import type {Material,Mesh,Object3D,Texture} from "three";
import {asset} from "./device";
import {adopt} from "./textureStream";

// drei's loader with two additions: phones read the lite copies, and textures join the shared memory policy.
type Json={textures?:{source?:number;extensions?:{EXT_texture_webp?:{source:number}}}[];images?:{bufferView?:number;mimeType?:string}[]};
type Parser={json:Json;associations:Map<unknown,{textures?:number}|undefined>;getDependency(type:string,i:number):Promise<ArrayBuffer>};
type Result={scene:Object3D;scenes:Object3D[];parser:Parser|null};
const plugin=(parser:Parser)=>({
  name:"HOHO_texture_memory",
  async afterRoot(result:Result){
    const found=new Map<number,Set<Texture>>();
    for(const root of result.scenes)root.traverse(o=>{
      const m=(o as Mesh).material as Material|Material[]|undefined;
      for(const mat of m?Array.isArray(m)?m:[m]:[])for(const v of Object.values(mat)){
        const t=v as Texture|null;
        if(!t?.isTexture)continue;
        const i=parser.associations.get(t)?.textures;
        if(i!==undefined)(found.get(i)??found.set(i,new Set()).get(i)!).add(t);
      }
    });
    for(const [i,textures] of found){
      const def=parser.json.textures![i],image=parser.json.images![def.extensions?.EXT_texture_webp?.source??def.source!];
      if(image.bufferView===undefined)continue;
      const bytes=await parser.getDependency("bufferView",image.bufferView);
      // Two glTF textures can share one image. Each Source keeps its own record.
      const bySource=new Map<unknown,Texture[]>();
      for(const t of textures)bySource.set(t.source,[...bySource.get(t.source)??[],t]);
      const blob=new Blob([bytes],{type:image.mimeType});
      for(const list of bySource.values())adopt(list,blob);
    }
  }
});
const extend=(loader:unknown)=>{(loader as {register(p:unknown):void}).register(plugin)};
/** the parser pins the whole file in memory after the scene is built */
const slim=<T,>(gltf:T)=>{(gltf as {parser?:unknown}).parser=null;return gltf};
export function useGLTF(path:string){return slim(load(asset(path),true,true,extend as never))}
useGLTF.preload=(path:string)=>load.preload(asset(path),true,true,extend as never);
useGLTF.clear=(path:string)=>load.clear(asset(path));
useGLTF.setDecoderPath=load.setDecoderPath;
