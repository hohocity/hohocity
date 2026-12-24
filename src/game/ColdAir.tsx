import {useFrame} from "@react-three/fiber";
import {useEffect,useMemo} from "react";
import * as T from "three";

// One small billboard pool for the whole cast. Sample the mouth once
// per puff, then let the vapour drift independently of the character.
export const mouths=new Set<T.Object3D>();
export function ColdAir(){
  const pool=useMemo(()=>{
    const count=54,geo=new T.BufferGeometry();
    const positions=new T.BufferAttribute(new Float32Array(count*3),3);
    const ages=new T.BufferAttribute(new Float32Array(count).fill(2),1);
    geo.setAttribute("position",positions);geo.setAttribute("life",ages);
    const mat=new T.ShaderMaterial({
      depthWrite:false,transparent:true,uniforms:{pixels:{value:640}},
      vertexShader:`
        uniform float pixels;attribute float life; varying float age;
        void main(){
          vec4 p=modelViewMatrix*vec4(position,1.); age=life;
          gl_Position=projectionMatrix*p;
          gl_PointSize=life>1.?0.:clamp(pixels*projectionMatrix[1][1]*(.037+.104*life)/max(.5,-p.z),0.,160.);
        }`,
      fragmentShader:`
        varying float age;
        void main(){
          if(age>=1.)discard;
          vec2 p=gl_PointCoord-.5;
          float fade=(1.-smoothstep(.04,.49,length(p)))*sin(age*3.14159);
          gl_FragColor=vec4(.38,.5,.66,.033*fade);
        }`,
    });
    const slots=Array.from({length:count},()=>new T.Vector3());
    return {points:new T.Points(geo,mat),positions,ages,slots,next:0,pos:new T.Vector3(),forward:new T.Vector3(),q:new T.Quaternion(),size:new T.Vector2(),cycle:new WeakMap<T.Object3D,number>()};
  },[]);
  useEffect(()=>()=>{pool.points.geometry.dispose();pool.points.material.dispose();},[pool]);
  useFrame(({camera,clock,gl},dt)=>{
    const {points,positions,ages,slots,pos,forward,q,cycle}=pool;
    const t=clock.elapsedTime;
    points.material.uniforms.pixels.value=gl.getDrawingBufferSize(pool.size).y;
    for(const head of mouths){
      if(!head.parent)continue;
      const due=cycle.get(head);
      if(due==null){cycle.set(head,t+(head.id%39)*.063);continue;}
      if(t<due)continue;
      cycle.set(head,t+2.35+(head.id%13)*.109);
      head.getWorldPosition(pos);
      if(pos.distanceToSquared(camera.position)>13*13)continue;
      const root=head.userData.actor as T.Group;
      if(!root?.visible)continue;
      forward.set(0,0,1).applyQuaternion(root.getWorldQuaternion(q));
      for(let i=0;i<3;i++){
        const j=pool.next++%slots.length;
        const p=slots[j].copy(forward).multiplyScalar(.153+i*.034).add(pos);
        p.y+=.015+.008*i;
        positions.setXYZ(j,p.x,p.y,p.z);
        ages.setX(j,.047*i);
        slots[j].copy(forward).multiplyScalar(.18+i*.046);
        slots[j].y=.075+i*.023;
      }
    }
    let active=0;
    for(let j=0;j<slots.length;j++){
      const a=ages.getX(j);
      if(a>=1)continue;
      const v=slots[j];active++;
      ages.setX(j,a+dt*1.3);
      positions.setXYZ(j,positions.getX(j)+dt*(v.x+.083*a),positions.getY(j)+dt*(v.y+.094*a),positions.getZ(j)+dt*v.z);
    }
    points.visible=active>0;
    if(active){ages.needsUpdate=true;positions.needsUpdate=true;}
  });
  return <primitive object={pool.points} frustumCulled={false}/>;
}
