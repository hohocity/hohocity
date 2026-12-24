import {streamTexture} from "./textureStream";
// Materials for the baked town (blender/town3.py). The light is Cycles' (a day and a night bake), so the town costs
// one texture fetch per pixel and no realtime lights or shadows: that is what keeps it smooth. Big surfaces carry a
// lightmap on uv1; small and dense pieces carry the bake in two vertex colours (COLOR_0 day, COLOR_1 night).
// Day blends into night with the clock; windows, bulbs and lamps glow after dark; the furnace and the cave glow
// with their live state; snow sparkles in the sun.
import * as THREE from "three";
import { ANCHOR } from "./world";
import {mirrorU} from "./Mirror";
import {airSun} from "./air";

export const bakedU = {
  uK: { value: 0 },                      // 0 = the day bake, 1 = the night bake
  uTint: { value: new THREE.Color(1, 1, 1) },
  uGlow: { value: 0 },                   // windows and bulbs: 0 by day, 1 at night
  uFire: { value: 1 },
  uTrain: { value: 0 },
  uCave: { value: 1 },
  uDay: { value: 1 },
};

/** one light level per holder-hill cottage (its windows), driven by Events' HillHouses */
export const plotU: { value: number }[] = Array.from({ length: 12 }, () => ({ value: 0 }));

type Src = THREE.MeshStandardMaterial;
export type Bake = { kind: "lm"; day: THREE.Texture; night: THREE.Texture; sd: number; sn: number } | { kind: "vc"; sd: number; sn: number };

const texCache: Record<string, THREE.Texture> = {};
function tile(url: string, raw = false) {
  return (texCache[url] ??= (() => {
    const t = streamTexture(url);
    t.colorSpace = raw ? THREE.NoColorSpace : THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
    return t;
  })());
}

/** which emission a material carries, by its Blender name */
function glowKind(name: string): "glow" | "fire" | "cave" | "plot" | null {
  if (name.startsWith("M_plotwin")) return "plot";
  if (/^M_(win|bulb)/.test(name) || /glass|window/i.test(name)) return "glow";
  if (name.startsWith("M_fire")) return "fire";
  if (name.startsWith("M_cave")) return "cave";
  return null;
}

export function bakedMaterial(src: Src, bake: Bake): THREE.MeshBasicMaterial {
  const name = src.name || "";
  const m = new THREE.MeshBasicMaterial({ color: src.color.clone(), map: src.map ?? null, side: src.side, transparent: false, alphaTest: src.alphaTest || 0 });
  m.name = name;
  const snow = /^M_snow/.test(name), path = /^M_path/.test(name);
  const world = snow || path;
  const gilded = name === "M_gold";
  const roof = name.startsWith("MI_RoundTiles");
  const wood = /^M_wood/.test(name);
  const ice = name==="M_ice";
  if (/^MI_Wood/.test(name)) m.color.multiplyScalar(.56);
  if (name === "M_green") m.color.multiply(new THREE.Color(.38,.47,.53));
  if (world) { m.map = null; m.color.set(0xffffff); }
  const gk = glowKind(name);
  // Walls, beams and plaster carry real normal maps. Light their relief on top of the bake.
  const relief = !world && !gk && !!src.map && !!src.normalMap;
  const solid = relief;
  const emit = src.emissive ? src.emissive.clone().multiplyScalar(Math.min(src.emissiveIntensity ?? 1, 3.2)) : new THREE.Color(0, 0, 0);
  if (gk === "plot") emit.setRGB(1.0, 0.62, 0.3).multiplyScalar(2.2);
  if (gk === "glow" && emit.getHex() === 0) emit.setRGB(1.0, 0.62, 0.3).multiplyScalar(1.6); // kit glass: warm interior light at night
  const u: Record<string, THREE.IUniform> = {
    ...bakedU,
    uSD: { value: bake.sd }, uSN: { value: bake.sn },
    uLmD: { value: bake.kind === "lm" ? bake.day : null }, uLmN: { value: bake.kind === "lm" ? bake.night : null },
    uEmit: { value: emit },
    uPlot: gk === "plot" ? plotU[Number(name.slice(10, 12)) || 0] : { value: 0 },
    uNormal: { value: world || ice ? tile("/ph/tex/"+(path?"cobble":"snow")+"_nor_gl.webp",true):null },
    uForge: { value: new THREE.Vector3(...ANCHOR("furnace_mouth")!.p) },
    uRelief: { value: relief ? src.normalMap : null }, uKey: { value: airSun }, ...mirrorU,
    uTex: { value: wood ? tile("/ph/tex/planks_diff.webp") : world ? tile(snow ? "/ph/tex/snow_diff.webp" : "/ph/tex/cobble_diff.webp") : null },
  };
  const lm = bake.kind === "lm";
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", `#include <common>
        varying vec3 vWP; varying vec3 vBD; varying vec3 vBN; varying vec2 vLm;
        ${lm ? "#ifndef USE_UV1\n attribute vec2 uv1;\n #endif" : "#if !defined(USE_COLOR) && !defined(USE_COLOR_ALPHA)\n attribute vec3 color;\n #endif\n attribute vec3 color_1;"}`)
      .replace("#include <project_vertex>", `#include <project_vertex>
        vWP = (modelMatrix * vec4(transformed, 1.0)).xyz;
        ${lm ? "vLm = uv1; vBD = vec3(0.0); vBN = vec3(0.0);" : "vLm = vec2(0.0); vBD = color; vBN = color_1;"}`);
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>
        varying vec3 vWP; varying vec3 vBD; varying vec3 vBN; varying vec2 vLm;
        ${relief ? "uniform sampler2D uRelief;" : ""} uniform vec4 uKey; uniform sampler2D uMirror; uniform mat4 uMirrorM; uniform float uMirrorOn;
        uniform sampler2D uNormal; uniform vec3 uForge; uniform sampler2D uLmD; uniform sampler2D uLmN; uniform sampler2D uTex; uniform float uSD; uniform float uSN;
        uniform float uK; uniform vec3 uTint; uniform float uGlow; uniform float uTrain; uniform float uFire; uniform float uCave; uniform float uDay; uniform vec3 uEmit; uniform float uPlot;
        float bHash(vec2 p){
          vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);
        }
        float frost(vec2 p){
          vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
          return mix(mix(bHash(i),bHash(i+vec2(1,0)),f.x),mix(bHash(i+vec2(0,1)),bHash(i+1.),f.x),f.y);
        }`)
      .replace("#include <map_fragment>", `#include <map_fragment>
        ${roof ? `{
          vec3 n = normalize(cross(dFdx(vWP),dFdy(vWP)));
          vec2 q=vWP.xz+vWP.y*.23;
          float drift=.6*frost(q*.91)+.26*frost(q*3.7)+.14*frost(q*24.);
          float cover=smoothstep(.18,.52,abs(n.y)*.82+drift*.37);
          diffuseColor.rgb=mix(diffuseColor.rgb*vec3(.38,.32,.36),vec3(.8,.87,.98)*(.8+.33*drift),cover);
        }` : ""}
        ${wood ? `{
          vec3 n=abs(normalize(cross(dFdx(vWP),dFdy(vWP))));
          vec2 uv=n.y>.7?vWP.xz:vec2(n.x>.7?vWP.z:vWP.x,vWP.y);
          diffuseColor.rgb*=vec3(.24)+1.6*texture2D(uTex,uv*.53).rgb;
        }` : ""}
        ${world ? `{ vec3 t = texture2D(uTex, vWP.xz * ${snow ? "0.22" : "0.45"}).rgb; diffuseColor.rgb *= ${snow ? "mix(vec3(0.86, 0.9, 0.97), t * 1.08, 0.55)" : "mix(t,vec3(dot(t,vec3(.3,.6,.1))),.63) * vec3(.51,.55,.62)"}; }` : ""}`)
      .replace(/#ifdef USE_LIGHTMAP[\s\S]*?#endif/, `{
          vec3 bd = ${lm ? "texture2D(uLmD, vLm).rgb" : "vBD"} * uSD;
          vec3 bn = ${lm ? "texture2D(uLmN, vLm).rgb" : "vBN"} * uSN;
          reflectedLight.indirectDiffuse += mix(max(bd,vec3(.093,.115,.153)) * uTint, max(bn,vec3(.018,.029,.05)), uK);
        }`)
      .replace("#include <opaque_fragment>", `
        ${gilded ? `outgoingLight=min(outgoingLight,vec3(.95,.68,.29))+vec3(.89,.46,.16)*uGlow;
          if(abs(vWP.x)<5.1 && abs(vWP.z-46.)<5.1 && vWP.y>2.5){
            vec2 d=vWP.xz-vec2(0.,46.);
            float r=length(d)/4.6;
            float rib=pow(abs(cos(atan(d.y,d.x)*8.)),28.);
            float gloss=pow(max(0.,1.-abs(r-.84)),14.);
            outgoingLight=vec3(.19,.081,.035)*(.58+r*.72)+vec3(.36,.182,.049)*(rib*.55+gloss)*(1.+.7*uGlow);
          }` : ""}
        ${solid ? `{
          vec3 V=normalize(cameraPosition-vWP),px=dFdx(vWP),py=dFdy(vWP),G=normalize(cross(px,py)),N=G;
          ${relief ? `vec2 sx=dFdx(vMapUv),sy=dFdy(vMapUv);
          vec3 qx=cross(G,px),qy=cross(py,G),T=qy*sx.x+qx*sy.x,B=qy*sx.y+qx*sy.y;
          float span=max(dot(T,T),dot(B,B));
          vec3 m=texture2D(uRelief,vMapUv).xyz*2.-1.;
          float close=1.-smoothstep(14.,46.,length(cameraPosition-vWP));
          if(span>0.)N=normalize((T*m.x+B*m.y)*inversesqrt(span)*1.25*close+G*m.z);
          // Sky from above and the street lamps from the side.
          outgoingLight*=1.+clamp(dot(N-G,vec3(.36,.82,.44))*.85+dot(N-G,V)*.35,-.55,.8);` : ""}
          float held=min(1.,dot(reflectedLight.indirectDiffuse,vec3(.9)));
          float gloss=pow(max(dot(N,normalize(V+uKey.xyz)),0.),42.);
          float edge=pow(1.-clamp(abs(dot(N,V)),0.,1.),4.);
          outgoingLight+=mix(vec3(.3,.42,.7),vec3(1.,.9,.74),uDay)*gloss*held*(.1+.32*uDay);
          outgoingLight+=mix(vec3(.05,.085,.16),vec3(.42,.52,.66),uDay)*edge*held*.42;
        }` : ""}
        ${world || ice ? `{
          vec3 V=normalize(cameraPosition-vWP);
          vec3 bump=texture2D(uNormal,vWP.xz*${path?"0.45":"0.22"}).xyz*2.-1.;
          ${path?`// The worn face of each stone, without the grit between them. Reflections and gloss live on the faces.
          vec3 facing=texture2D(uNormal,vWP.xz*.45,3.2).xyz*2.-1.;
          float face=smoothstep(.2,.42,dot(texture2D(uTex,vWP.xz*.45,1.5).rgb,vec3(.3,.6,.1)));`:""}
          vec3 N=normalize(vec3(bump.x*${ice?"0.15":"0.68"},bump.z,bump.y*${ice?"0.15":"0.68"}));
          vec3 key=normalize(vec3(.55,.62,.51));
          float rim=pow(1.-clamp(dot(N,V),0.,1.),4.);
          float glint=pow(max(0.,dot(N,normalize(V+key))),28.);
          float driftNoise=frost(vWP.xz*.63);
          outgoingLight*=.81+.25*max(dot(N,key),0.);
          outgoingLight+=mix(vec3(.105,.18,.31),vec3(.47,.62,.8),uDay)*rim*${ice?"0.8":path?"(.12+.38*driftNoise)":".19"};
          outgoingLight+=vec3(1.,.84,.65)*glint*(.04+.29*uDay)${path?"*face":""};
          vec3 delta=vWP-uForge;
          outgoingLight+=vec3(1.,.21,.03)*uFire*.115*exp(-.14*dot(delta,delta));
          // Broken streaks from the market stalls and the Carnival Row shops.
          // Intersect the reflected view ray with the two rows in lane space.
          if(vWP.y<.16){
            bool east=vWP.x>17. && abs(vWP.z)<7.;
            vec2 p=east?vWP.zx:vWP.xz;
            vec2 view=east?V.zx:V.xz;
            if(abs(p.x)<7. && p.y>11. && p.y<46.){
              float wall=east?4.55:4.23;
              float side=view.x>0.?-1.:1.;
              float range=(wall-side*p.x)/max(.074,abs(view.x));
              vec2 image=vec2(p.y-range*view.y,range*max(.01,V.y));
              image+=(${path?"facing":"bump"}.xy*.5+vec2(.2,.28)*(driftNoise-.5))*(.4+range*.111);
              float fall=smoothstep(east?22.:14.,east?24.:18.,image.x)*(1.-smoothstep(east?38.:34.,east?41.:37.,image.x));
              float u=abs(fract((image.x-(east?24.:17.))/6.)-.5);
              float band=1.-smoothstep(.28,1.55,abs(image.y-1.68));
              float rooms=(1.-smoothstep(.18,.31,abs(fract(image.y/3.08)-.5)))*(1.-smoothstep(.125,.32,abs(fract(u*2.)-.5)))*.44;
              float shape=band*(1.-smoothstep(east?.31:.17,.43,u))+.62*rooms;
              float wet=smoothstep(.19,.7,driftNoise+.23*${path?"facing":"bump"}.y)${path?"*(.25+.75*face)":""};
              outgoingLight+=vec3(1.,.46,.136)*fall*shape*(.04+.4*wet)*(.26+.74*uGlow)*(1.-uMirrorOn);
              float along=east?abs(fract((p.y-24.)/6.)-.5)*6.:abs(fract((p.y-17.)/6.)-.5)*6.;
              float dist=wall-abs(p.x);
              float coverage=smoothstep(east?22.:14.,east?25.:18.,p.y)*(1.-smoothstep(east?38.:34.,east?41.:38.,p.y));
              outgoingLight+=vec3(.148,.049,.012)*coverage*exp(-.33*(dist*dist+along*along))*(.36+.64*uGlow);
            }
          }
          // Wet pavers. Project the emissive windows onto their mirrored
          // street planes. No extra scene render or screen-space raymarch.
          if(vWP.z< -3. && vWP.z> -30. && abs(vWP.x)<12. && vWP.y<.12){
            float contact=abs(abs(vWP.x)-7.);
            float shade=1.-smoothstep(1.65,3.25,contact);
            outgoingLight*=1.-.66*shade*(1.-smoothstep(.3,1.75,abs(vWP.z+18.)));
            vec2 q=vWP.xz-cameraPosition.xz;
            float r=max(length(q),.1);
            vec2 dir=q/r;
            vec2 worn=${path?"facing":"bump"}.xy;
            float rough=clamp(.17+abs(worn.x)*.62+driftNoise*.32,0.,1.);
            float wet=smoothstep(.29,.74,driftNoise+.12*worn.y)${path?"*(.2+.8*face)":""};
            vec3 ref=vec3(0.);
            for(int i=0;i<3;i++){
              vec3 source=i==0?vec3(7.13,1.21,-17.5):i==1?vec3(-6.7,1.94,-18.):vec3(uTrain,8.36,-27.56);
              vec2 to=source.xz-vWP.xz;
              float ahead=dot(to,dir);
              float side=to.x*dir.y-to.y*dir.x;
              float width=i==0?1.2:i==1?2.2:5.;
              float aspect=ahead*max(.06,V.y)/max(.1,length(V.xz));
              float band=(aspect-source.y)/(source.y*.56+.48);
              side+=worn.x*(.57+abs(ahead)*.08);
              float power=1./(1.+band*band*3.+pow(abs(side/width),4.));
              power*=smoothstep(0.,1.,ahead);
              ref+=power*(i==0?vec3(1.,.19,.026)*uFire*.67:i==1?vec3(.97,.48,.16):vec3(.8,.38,.11));
            }
            float fall=smoothstep(3.,7.,-vWP.z)*(1.-smoothstep(24.,30.,-vWP.z))*(1.-smoothstep(9.,12.,abs(vWP.x)));
            outgoingLight+=ref*(.07+.5*wet)*(1.-rough*.71)*(.42+.58*uGlow)*fall*(1.-uMirrorOn);
          }
          ${path||ice?`if(uMirrorOn>.004&&vWP.y<.75){
            vec4 mp=uMirrorM*vec4(vWP.x,.05,vWP.z,1.);
            vec2 at=mp.xy/mp.w;
            float far=length(cameraPosition-vWP);
            vec2 bend=${path?"facing":"bump"}.xy*${ice?".006":".05"}*smoothstep(0.,5.,far);
            float wetness=${ice?"1.":"smoothstep(.12,.72,driftNoise+.25*facing.y)*(.18+.82*face)"};
            float rough=${ice?".8":"mix(3.9,1.7,wetness)"};
            vec3 seen=vec3(0.);
            // Rough stone smears a reflection towards the viewer. Three taps along that line.
            for(int i=0;i<3;i++){
              vec2 tap=at+bend+vec2(0.,(float(i)-1.)*${ice?".006":".026"});
              seen+=min(textureLod(uMirror,clamp(tap,vec2(.002),vec2(.998)),rough).rgb,vec3(3.2))*(i==1?.44:.28);
            }
            float fres=${ice?".2":".1"}+.9*pow(1.-clamp(dot(normalize(${path?"vec3(facing.x*.6,1.,facing.y*.6)":"N+vec3(0.,1.6,0.)"}),V),0.,1.),3.6);
            float share=uMirrorOn*fres*${ice?".85":"(.16+.84*wetness)"}*(1.-smoothstep(40.,75.,far));
            outgoingLight=outgoingLight*(1.-.55*share)+seen*share;
          }`:""}
          ${path?`outgoingLight+=vec3(.46,.55,.7)*smoothstep(.66,.89,driftNoise*.6+frost(vWP.xz*5.)*.24+bump.y*.13+.09)*(.24+.76*uDay);`:""}
        }` : ""}
        ${gk === "glow" ? (/^M_bulb/.test(name) ? "outgoingLight += uEmit * mix(0.033, 1.14, uGlow);" : "outgoingLight = mix(outgoingLight*.26+vec3(.046,.084,.12),uEmit*vec3(.89,.58,.33)*(.59+.43*frost(floor(vWP.xz+vWP.y*.2))),uGlow);") : gk === "fire" ? "outgoingLight += uEmit * uFire * 0.45;" : gk === "cave" ? "outgoingLight += uEmit * uCave;" : gk === "plot" ? "outgoingLight += uEmit * uPlot;" : ""}
        ${snow ? `{
          vec3 V = normalize(cameraPosition - vWP);
          if(vWP.y>2.1){float l=dot(outgoingLight,vec3(.2126,.7152,.0722));outgoingLight=mix(outgoingLight,vec3(.89,.94,1.)*max(l,.14),uDay*.72);}
          float hsh = bHash(floor(vWP.xz * 26.0) + floor(V.xz * 9.0) * 17.0);
          float sp = step(0.988, hsh) * uDay * (1.0-smoothstep(3.0,28.0,length(cameraPosition - vWP)));
          outgoingLight += vec3(1.0, 0.98, 0.92) * sp * 1.4;
        }` : ""}
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => `baked-${relief}-${solid}-${gilded}-${roof}-${wood}-${ice}-${bake.kind}-${snow ? "s" : path ? "p" : "n"}-${gk ?? ""}-${/^M_bulb/.test(name) ? "b" : ""}`;
  return m;
}
