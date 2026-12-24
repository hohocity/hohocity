import {useMemo} from "react";
import {Uniform} from "three";
import {BlendFunction,Effect,EffectAttribute} from "postprocessing";

// The last pass: contrast-adaptive sharpening (it recovers the detail lost when the frame is drawn below native
// resolution), a cool-shadow and warm-highlight grade, a soft vignette and a dither that keeps the night sky free of bands.
const FRAG=`
uniform float sharp;
float hash12(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
void mainImage(const in vec4 inputColor,const in vec2 uv,out vec4 outputColor){
  vec3 c=inputColor.rgb;
  vec3 a=texture2D(inputBuffer,uv+vec2(texelSize.x,0.)).rgb,b=texture2D(inputBuffer,uv-vec2(texelSize.x,0.)).rgb;
  vec3 d=texture2D(inputBuffer,uv+vec2(0.,texelSize.y)).rgb,e=texture2D(inputBuffer,uv-vec2(0.,texelSize.y)).rgb;
  vec3 lo=min(c,min(min(a,b),min(d,e))),hi=max(c,max(max(a,b),max(d,e)));
  // Less on edges that already have full contrast, so bulbs and signs get no halo.
  vec3 room=sqrt(clamp(min(lo,1.-hi)/max(hi,vec3(.0001)),0.,1.));
  vec3 w=room*-sharp;
  c=clamp((c+(a+b+d+e)*w)/(1.+4.*w),0.,1.);
  float l=dot(c,vec3(.2126,.7152,.0722));
  c=mix(vec3(l),c,1.09);
  vec3 s=sqrt(max(c,0.));
  s=mix(s,s*s*(3.-2.*s),.2);
  s+=vec3(-.005,.001,.008)*(1.-smoothstep(0.,.42,l))*smoothstep(0.,.02,l)+vec3(.013,.004,-.012)*smoothstep(.35,.95,l);
  c=s*s;
  vec2 q=uv-.5;
  c*=1.-.34*smoothstep(.2,.95,dot(q,q)*2.1);
  c+=(hash12(uv*resolution)-.5)*(.0035+.006*sqrt(max(l,0.)))*.6;
  outputColor=vec4(max(c,0.),inputColor.a);
}`;
class FinishEffect extends Effect{
  constructor(sharp:number){super("FinishEffect",FRAG,{blendFunction:BlendFunction.NORMAL,attributes:EffectAttribute.CONVOLUTION,uniforms:new Map([["sharp",new Uniform(sharp)]])})}
}
export function Finish({sharp}:{sharp:number}){
  const effect=useMemo(()=>new FinishEffect(sharp),[sharp]);
  return <primitive object={effect} dispose={null}/>;
}
