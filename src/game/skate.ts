import * as THREE from "three";
// Shared skating cycle. Extend the pushing leg sideways, transfer weight to
// the planted blade and keep the torso angled into the glide.

export function skateCycle(walk:THREE.AnimationClip){
  const c=walk.clone();
  c.name="Skate_Loop";
  const q=new THREE.Quaternion(),offset=new THREE.Quaternion();
  for(const t of c.tracks){
    const v=t.values;
    for(let i=0;i<t.times.length;i++){
      const p=t.times[i]/c.duration*Math.PI*2;
      if(t.name==="pelvis.position"){
        v[3*i]=.096*Math.sin(p-.4);
        v[3*i+2]=.867+.014*Math.cos(2*p);
      }else if(t.name==="thigh_l.quaternion"||t.name==="thigh_r.quaternion"){
        const side=t.name==="thigh_l.quaternion"?1:-1;
        const push=Math.max(0,-side*Math.cos(p-.32));
        offset.setFromAxisAngle(new THREE.Vector3(0,0,1),side*(.065+.38*push));
        q.fromArray(v,i*4).premultiply(offset).toArray(v,i*4);
      }else if(t.name==="spine_01.quaternion"){
        offset.setFromEuler(new THREE.Euler(.285,0,-.16*Math.sin(p-.4)));
        q.fromArray(v,i*4).premultiply(offset).toArray(v,i*4);
      }
    }
  }
  return c;
}

