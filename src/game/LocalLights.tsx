import {forwardRef,useImperativeHandle,useLayoutEffect,useMemo,useRef} from "react";
import {useFrame,type ThreeElements} from "@react-three/fiber";
import {PointLight,Vector3} from "three";

// Never vary NUM_POINT_LIGHTS when a gift lands or an event starts.
// The hidden sources follow their parents. Only the pool is rendered.
type Source={light:PointLight;position:Vector3;rank:number};
const sources:Source[]=[];
export const LightCue=forwardRef<PointLight,ThreeElements["pointLight"]>(function LightCue(props,ref){
  const light=useRef<PointLight>(null!);
  useImperativeHandle(ref,()=>light.current,[]);
  useLayoutEffect(()=>{
    const s={light:light.current,position:new Vector3(),rank:0};
    sources.push(s);
    return ()=>{const i=sources.indexOf(s);if(i>=0)sources.splice(i,1);};
  },[]);
  return <pointLight {...props} ref={light} visible={false}/>;
});

export function LocalLights(){
  const pool=useMemo(()=>Array.from({length:5},()=>new PointLight(0xffffff,0)),[]);
  const focus=useMemo(()=>new Vector3(),[]);
  useFrame(({camera})=>{
    camera.getWorldDirection(focus).multiplyScalar(5).add(camera.position);
    for(const s of sources){
      s.light.getWorldPosition(s.position);
      const d=s.position.distanceToSquared(focus);
      s.rank=s.light.intensity/(4+d);
    }
    sources.sort((a,b)=>b.rank-a.rank);
    for(let i=0;i<pool.length;i++){
      const light=pool[i],source=sources[i];
      if(!source){light.intensity=0;continue;}
      const l=source.light;
      light.position.copy(source.position);
      light.intensity=l.intensity;
      light.color.copy(l.color);
      light.distance=l.distance;
      light.decay=l.decay;
    }
  });
  return <>{pool.map(l=><primitive key={l.uuid} object={l}/>)}</>;
}
