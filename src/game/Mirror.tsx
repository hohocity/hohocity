import {useFrame,useThree} from "@react-three/fiber";
import {useEffect,useMemo,useRef} from "react";
import * as THREE from "three";
import {live} from "./state";

// The wet street. The town is drawn once more, mirrored in the plane of the pavers at reduced size, and baked.ts
// blends it in where the stones are wet. Mip levels give the soft, stretched look of rough stone.
export const mirrorU={uMirror:{value:null as THREE.Texture|null},uMirrorM:{value:new THREE.Matrix4()},uMirrorOn:{value:0}};
const PLANE=.05;
export function Mirror(){
  const size=useThree(s=>s.size);
  const target=useMemo(()=>new THREE.WebGLRenderTarget(4,4,{type:THREE.HalfFloatType,generateMipmaps:true,minFilter:THREE.LinearMipmapLinearFilter}),[]);
  const eye=useMemo(()=>new THREE.PerspectiveCamera(),[]);
  const t=useMemo(()=>({look:new THREE.Vector3(),up:new THREE.Vector3(),plane:new THREE.Plane(),clip:new THREE.Vector4(),q:new THREE.Vector4()}),[]);
  useEffect(()=>{
    const k=Math.min(.5,800/size.width);
    target.setSize(Math.round(size.width*k),Math.round(size.height*k));
  },[target,size]);
  useEffect(()=>{
    mirrorU.uMirror.value=target.texture;
    return ()=>{mirrorU.uMirror.value=null;mirrorU.uMirrorOn.value=0;target.dispose()};
  },[target]);
  const turn=useRef(0);
  useFrame(({gl,scene,camera})=>{
    const lens=camera as THREE.PerspectiveCamera,y=lens.position.y;
    // The hall is indoors, and from high up the street is too far away to read a reflection in.
    const use=!live.constrained&&lens.position.z<150&&y>PLANE+.1&&y<14;
    mirrorU.uMirrorOn.value=THREE.MathUtils.damp(mirrorU.uMirrorOn.value,use?1:0,5,.016);
    if(!use){if(mirrorU.uMirrorOn.value<.01)mirrorU.uMirrorOn.value=0;return}
    // Every second frame is enough. The image keeps the matrix it was drawn with, so it stays fixed to the street.
    if(turn.current++%2)return;
    lens.updateMatrixWorld();
    lens.getWorldDirection(t.look);t.up.set(0,1,0).applyQuaternion(lens.quaternion);
    eye.position.set(lens.position.x,2*PLANE-y,lens.position.z);
    eye.up.set(t.up.x,-t.up.y,t.up.z).negate();
    eye.lookAt(eye.position.x+t.look.x,eye.position.y-t.look.y,eye.position.z+t.look.z);
    eye.near=lens.near;eye.far=90;eye.updateMatrixWorld();
    eye.fov=lens.fov;eye.aspect=lens.aspect;eye.updateProjectionMatrix();
    const P=eye.projectionMatrix.elements;
    mirrorU.uMirrorM.value.set(.5,0,0,.5, 0,.5,0,.5, 0,0,.5,.5, 0,0,0,1).multiply(eye.projectionMatrix).multiply(eye.matrixWorldInverse);
    // Oblique near plane: cut everything under the street.
    t.plane.setFromNormalAndCoplanarPoint(t.up.set(0,1,0),t.look.set(0,PLANE,0)).applyMatrix4(eye.matrixWorldInverse);
    const c=t.clip.set(t.plane.normal.x,t.plane.normal.y,t.plane.normal.z,t.plane.constant);
    t.q.set((Math.sign(c.x)+P[8])/P[0],(Math.sign(c.y)+P[9])/P[5],-1,(1+P[10])/P[14]);
    c.multiplyScalar(2/c.dot(t.q));
    P[2]=c.x;P[6]=c.y;P[10]=c.z+1-.003;P[14]=c.w;
    eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert();
    const auto=gl.shadowMap.autoUpdate,due=gl.shadowMap.needsUpdate,on=mirrorU.uMirrorOn.value,tone=gl.toneMapping;
    gl.shadowMap.autoUpdate=false;gl.shadowMap.needsUpdate=false;gl.toneMapping=THREE.NoToneMapping;mirrorU.uMirrorOn.value=0;
    // The pavers must not read the image they are being drawn into.
    mirrorU.uMirror.value=null;
    gl.setRenderTarget(target);gl.clear();gl.render(scene,eye);gl.setRenderTarget(null);
    mirrorU.uMirror.value=target.texture;mirrorU.uMirrorOn.value=on;gl.toneMapping=tone;gl.shadowMap.autoUpdate=auto;gl.shadowMap.needsUpdate=due;
  },.5);
  return null;
}
