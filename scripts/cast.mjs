// Retarget Grab3D's skinned A-pose meshes to the animation library's T-pose.
// Source GLBs live outside public. Rerun with node scripts/cast.mjs [role].
import {NodeIO} from '@gltf-transform/core';
import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import {dedup,meshopt,prune,simplify,textureCompress,weld} from '@gltf-transform/functions';
import {MeshoptEncoder,MeshoptDecoder,MeshoptSimplifier} from 'meshoptimizer';
import sharp from 'sharp';
import {Matrix4,Vector3,Quaternion} from 'three';
import {mkdirSync,statSync} from 'node:fs';
const cast={santa:'santa-claus',elf:'christmas-elf',elf2:'elf-toymaker',kid:'kid-in-snowsuit',guide:'hiker',man:'guitarist',man2:'fisherman',woman:'female-pilot',warden:'beekeeper',tailor:'business-woman',woman2:'mrs-claus',krampus:'hooded-rogue'};
const names={Hips:'pelvis',Spine02:'spine_01',Spine01:'spine_02',Spine:'spine_03',neck:'neck_01',Head:'Head',headfront:'face',head_end:'crown'};
for(const side of ['Left','Right']) for(const [from,to] of Object.entries({Shoulder:'clavicle',Arm:'upperarm',ForeArm:'lowerarm',Hand:'hand',UpLeg:'thigh',Leg:'calf',Foot:'foot',ToeBase:'ball'}))
 names[side+from]=to+'_'+side[0].toLowerCase();
for(const side of ['Left','Right'])for(const finger of ['Middle','Index','Ring','Pinky','Thumb'])for(let i=1;i<=3;i++)
 names[side+'Hand'+finger+i]=finger.toLowerCase()+'_0'+i+'_'+side[0].toLowerCase();
const citizens=['man','woman','tailor','warden'];
await Promise.all([MeshoptEncoder.ready,MeshoptDecoder.ready,MeshoptSimplifier.ready]);
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.encoder':MeshoptEncoder,'meshopt.decoder':MeshoptDecoder});
const lib=(await io.read('public/game/anims.glb')).getRoot();
const ref=Object.fromEntries(lib.listNodes().map(n=>[n.getName(),n]));
const pos=n=>new Vector3(...n.getWorldTranslation());
const rot=n=>new Quaternion(...n.getWorldRotation());
const unit=new Vector3(1,1,1);
mkdirSync('blender/cast/output',{recursive:true});
for(const [role,slug] of Object.entries(cast)){
 if(process.argv[2]&&(process.argv[2]==='town'?!citizens.includes(role):role!==process.argv[2]))continue;
 const resident=citizens.includes(role),hero=['man','woman'].includes(role);
 const doc=await io.read('blender/cast/'+slug+'.glb'), root=doc.getRoot(), scene=root.listScenes()[0];
 const oldNodes=root.listNodes();
 const skin=root.listSkins()[0],mesh=root.listNodes().find(n=>n.getMesh()),joints=skin.listJoints();
 const src=Object.fromEntries(joints.map(n=>[names[n.getName()],n]));
 if(!src.pelvis||!src.hand_l)throw Error(slug+' skeleton');
 for(const anim of root.listAnimations())anim.dispose();
 // Read actual skin bind origins, including centimetre-scale armatures.
 const origin={},twist={};
 for(const [i,n] of joints.entries()){
   const key=names[n.getName()];
   if(!key)throw Error(n.getName());
   const bind=new Matrix4().fromArray(skin.getInverseBindMatrices().getElement(i,[])).invert();
   origin[key]=new Vector3().setFromMatrixPosition(bind);
   twist[key]=new Quaternion();
 }
 const size=origin.pelvis.y/pos(ref.pelvis).y;
 // Align each limb separately, preserving the model's elbows and knee spacing.
 for(const s of ['_l','_r']){
   for(const [a,b] of [['upperarm','lowerarm'],['lowerarm','hand'],['thigh','calf'],['calf','foot']]){
     const i=a+s,j=b+s;
     twist[i].setFromUnitVectors(pos(ref[j]).sub(pos(ref[i])).normalize(),origin[j].clone().sub(origin[i]).normalize());
   }
   twist['hand'+s]=twist['lowerarm'+s];
   for(const k in twist)if(k.endsWith(s)&&/^(middle|index|ring|pinky|thumb)/.test(k))twist[k]=twist['hand'+s];
 }
 const body=doc.createNode('root').setRotation(ref.root.getRotation()).setScale([size,size,size]);
 const nodes={root:body};
 const matrices=[];
 function create(k){
   if(nodes[k])return nodes[k];
   const r=ref[k],p=r?.getParentNode()?.getName()??'Head';
   const parent=create(p);
   const q=r?new Quaternion(...r.getRotation()):new Quaternion();
   const loc=k==='pelvis'?ref.pelvis.getTranslation():origin[k].clone().sub(origin[p])
      .applyQuaternion(twist[p].clone().invert()).applyQuaternion(rot(ref[p]).invert()).divideScalar(size).toArray();
   const bone=doc.createNode(k).setTranslation(loc).setRotation(q.toArray());
   parent.addChild(bone);
   return nodes[k]=bone;
 }
 const replaced=doc.createSkin().setSkeleton(body);
 for(const joint of joints){
   const k=names[joint.getName()];
   replaced.addJoint(create(k));
   const q=twist[k].clone().multiply(rot(ref[k]||ref.Head));
   matrices.push(...new Matrix4().compose(origin[k],q,unit.clone().multiplyScalar(size)).invert().toArray());
 }
 // A palm attachment gives thrown props a consistent grip without individual finger bones.
 for(const s of ['_l','_r']){
   if(nodes['middle_01'+s])continue;
   const n=doc.createNode('middle_01'+s).setTranslation(ref['middle_01'+s].getTranslation());
   nodes['hand'+s].addChild(n);
   replaced.addJoint(n);
   matrices.push(...new Matrix4().toArray());
 }
 replaced.setInverseBindMatrices(doc.createAccessor().setType('MAT4').setArray(new Float32Array(matrices)).setBuffer(root.listBuffers()[0]));
 for(const node of scene.listChildren())scene.removeChild(node);
 scene.addChild(body).addChild(doc.createNode(role).setMesh(mesh.getMesh()).setSkin(replaced));
 for(const old of oldNodes)old.dispose();
 skin.dispose();
 root.getAsset().copyright='CC0 | Grab3D '+slug+' | retargeted for HO HO HOLD';
 await doc.transform(prune({keepLeaves:true}),dedup(),weld(),simplify({simplifier:MeshoptSimplifier,ratio:hero?.126:resident?.077:['santa','guide','elf'].includes(role)?.105:.065,error:.008}),
   textureCompress({encoder:sharp,slots:/baseColorTexture/,targetFormat:'webp',resize:hero?[2048,2048]:resident?[1536,1536]:[1024,1024],quality:resident?89:84}),
   textureCompress({encoder:sharp,slots:/normalTexture/,targetFormat:'webp',resize:hero?[1536,1536]:[1024,1024],quality:85}),
   textureCompress({encoder:sharp,slots:/metallicRoughnessTexture|occlusionTexture/,targetFormat:'webp',resize:[512,512],quality:79}),
   meshopt({encoder:MeshoptEncoder,level:'medium'}));
 const out='blender/cast/output/'+role+'.glb';
 await io.write(out,doc);
 console.log(role,Math.round(statSync(out).size/1024),'KB',root.listMeshes()[0].listPrimitives()[0].getIndices().getCount()/3,'triangles');
}
