// Pack the existing CC0 Poly Haven models for the high detail tier.
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { textureCompress, dedup, meshopt, simplify, weld } from "@gltf-transform/functions";
import { MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
import sharp from "sharp";
await Promise.all([MeshoptEncoder.ready,MeshoptSimplifier.ready]);
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({"meshopt.encoder":MeshoptEncoder});
for (const name of ["wooden_lantern_01","wine_barrel_01","wooden_crate_01","wooden_bucket_01"]){
  const doc=await io.read("public/ph/models/"+name+"/"+name+".gltf");
  await doc.transform(dedup(),weld(),simplify({simplifier:MeshoptSimplifier,ratio:.31,error:.003}),textureCompress({encoder:sharp,targetFormat:"webp",quality:83,resize:[512,512]}),meshopt({encoder:MeshoptEncoder,level:"medium"}));
  await io.write("public/game/"+name+".glb",doc);
}
