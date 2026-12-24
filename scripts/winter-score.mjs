// "Above the chimneys" • original 120 BPM trailer cue for HO HO HOLD.
// Stereo glockenspiel, bowed ostinato, brass swells and tuned percussion.
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
const sr=44100,len=110*sr,tau=2*Math.PI;
const L=new Float32Array(len),R=new Float32Array(len);
let seed=442;const rand=()=>((seed=seed*16807%2147483647)/2147483647)*2-1;
const tone=m=>440*2**((m-69)/12);
function play(at,dur,gain,pan,fn){
 const s=Math.round(sr*at),n=Math.min(Math.round(sr*dur),len-s);
 const l=gain*Math.sqrt(1-pan),r=gain*Math.sqrt(1+pan);
 for(let i=0;i<n;i++){const v=fn(i/sr,i/n)*Math.min(1,i/27,(n-i)/173);if(s+i>=0){L[s+i]+=l*v;R[s+i]+=r*v}}
}
const {sin,exp,PI}=Math;
function chime(at,m,g=.12,pan=.1){
 const w=tone(m)*tau;
 play(at,3.1,g,pan,t=>exp(-2.9*t)*(sin(w*t)+.36*sin(w*2.007*t)+.25*sin(w*2.74*t)*exp(-8*t)+.28*sin(w*4.08*t)*exp(-10*t)));
}
function bowed(at,m,dur,vol,pan,long=false){
 const w=tau*tone(m),vibrato=4.8+rand()*.25;
 play(at,dur,vol,pan,(t,u)=>{
   const p=w*t+.069*sin(t*tau*vibrato),s=sin(p);
   return Math.min(1,t/(long?.28:.027))*Math.min(1,(1-u)*5)*(long?.69+.32*sin(PI*u):.88*exp(-3.85*u)+.12)*
    (s+.35*sin(p*2)+.31*sin(p*3)+.22*sin(p*4.007)+.17*sin(p*5)+.14*sin(p*7)+.19*sin(p*1.007)+.32*sin(p*.996)+.031*rand());
 });
}
function horn(at,m,dur,g){
 for(const sign of [-1,1]){
  const w=tau*tone(m)*(1+.0025*sign);
  play(at,dur,g,sign*.46,(t,u)=>{
   const p=w*t+.12*sin(t*28),e=Math.min(t*9,1)*(1-u**3);
   return e*(sin(p)+.66*sin(2*p)+.36*sin(3*p)+.18*sin(4*p)+.093*sin(7*p))*(1+.18*sin(u*4));
  });
 }
}
function drum(at,g=.36,hz=48,pan=0){
 let z=0;
 play(at,1.09,g,pan,t=>{
   z+=.36*(rand()-z);
   return (sin(tau*hz*t+13*(1-exp(-27*t)))+.17*sin(636*t+2*sin(t*99)))*exp(-7*t)+z*.96*exp(-21*t)+.8*rand()*exp(-380*t);
 });
}
function hit(at,g=.55){
 drum(at,g,42);
 play(at,2.94,g*.39,0,t=>sin(tau*(32*t+.8*sin(t*3.4))+9*(1-exp(-12*t)))*exp(-1.83*t));
 let low=0;
 play(at,2.5,.114,-.2,t=>{low+=.19*(rand()-low);return (rand()*.45+low)*exp(-t*2.25)});
}
function lift(at,dur,g=.16){
 let z=0;
 play(at-dur,dur+.42,g,rand()*.45,(t,u)=>{
   const f=t/dur;z+=(.026+.24*u)*(rand()-z);
   return (z+.057*sin(2*PI*(171+114*f)*t)+.028*sin(2*PI*(388+150*f)*t))*(f<1?f**3:exp(-13*(t-dur)));
 });
}
function snare(at,g=.115){
 let low=0;
 play(at,.43,g,-.13,t=>{low+=(rand()-low)*.72;return (low+.78*sin(1180*t+4*sin(41*t))*exp(-25*t))*exp(-12*t)});
}
function jingle(at,g=.026){
 let v=0;
 play(at,.138,g,rand()*.77,t=>{const n=rand(),h=n-v;v=n;return (h+.43*sin(4451*t)*sin(21636*t))*exp(-25*t)});
}
const chords=[[38,45,50,53,57,64],[34,41,50,53,57,62],[41,48,53,57,60,65],[36,43,48,52,55,62]];
const melody=[74,81,77,76,74,69,72,76,77,81,84,81,79,76,72,69];
for(let bar=0;bar<54;bar++){
 const at=bar*2,ch=chords[(bar+1)%4];
 const quiet=at>=22&&at<42,build=at>=42&&at<54,drive=at>=54&&at<70||at>=82&&at<104;
 const level=quiet?.52:at<6?.35:drive?1:.79;
 const root=ch[0];
 if(at<104){
   for(let j=0;j<5;j++)bowed(at-.049+rand()*.019,ch[j],2.41,(j<2?.037:.021)*level,j*.31-.6,true);
   play(at,2.07,.111*level,0,(t,u)=>sin(t*tau*tone(root-12))*Math.min(1,t*14,(1-u)*11));
 }
 if(at>=6&&at<104){
  const notes=[0,2,1,3,2,1,4,2];
  for(let j=0;j<8;j++){
   if(quiet&&j%2)continue;
   const vol=(j%4?.061:.099)*level;
   bowed(at+.25*j,ch[notes[j]],.27,vol,((j*5)%8-3.5)/7);
   if(drive)bowed(at+.25*j+.009,ch[notes[j]]+12,.25,.032,j%2?.45:-.45);
   if(!quiet||j%2===0)jingle(at+.25*j,.017*level);
  }
  if(!quiet||bar%2===0)drum(at,level*.32);
  if(drive||build||at>=12&&at<22){
   drum(at+.753,.16*level,73,-.24);drum(at+1.502,.19*level,60,.31);
   snare(at+1,.146*level);snare(at+1.029,.055*level);
  }
  if(drive||[6,8,10,18,20,74,76].includes(at)){
    horn(at,root,1.89,.046*level);horn(at+.018,ch[1],1.84,.023*level);
    horn(at+.14,melody[(bar*2+2)%16]-12,1.63,.024*level);
  }
  if(at>72&&at<82||build)for(let j=0;j<8;j++)if(j%2===0||bar%2===0)snare(at+j*.25,.021+.055*j/8);
 }
 if(at<104){
  const m=(bar*2+2)%16;
  chime(at,melody[m],.096*level,-.28);
  if(bar%2||drive||quiet)chime(at+1,melody[m+1],.069*level,.34);
  if(drive||quiet&&bar%2)chime(at+1.5,melody[(m+2)%16]+12,.038,.51);
 }
}
for(const [at,m] of [[.2,74],[1.4,81],[3.08,77],[4.1,76],[5.28,69],[5.55,74],[5.79,81],[104,74],[104.5,81],[105,86],[106,74]])chime(at,m,.13);
for(const at of [.04,2,6,15,18,22,42,50,54,60,69,76,82,86,91,97,103])hit(at,.47);
for(const at of [2,6,11,15,18,22,26,30,34,37,42,49,54,60,65,69,73,76,80,83,86,91,97,103])lift(at,at===6||at===42||at===91||at===103?2.59:.94,at<42?.172:.216);
for(let j=0;j<4;j++){horn(103,[38,45,50,53][j],4.41,.043);bowed(103.018,[50,53,57,64][j],5.01,.048,j*.34-.51,true)}
// Cross-fed early reflections. The announcer and close mechanical effects stay up front.
for(const [sec,g] of [[.067,.104],[.127,.078],[.193,.11],[.282,.091],[.373,.063],[.526,.055],[.78,.033]]){
 const d=Math.round(sec*sr);for(let j=d;j<len;j++){L[j]+=R[j-d]*g;R[j]+=L[j-d+23]*g}
}
const files=new Map();
function fx(file,at,gain,dur=9,pan=0,rate=1,voice=false){
 if(!files.has(file)){
   const bytes=execFileSync("ffmpeg",["-v","error","-i","public/audio/"+file+".mp3","-ac","1","-ar",String(sr),"-f","f32le","-"],{maxBuffer:16000000});
   const s=new Float32Array(bytes.buffer,bytes.byteOffset,bytes.length/4);
   let pk=.00001;for(let v of s)pk=Math.max(pk,Math.abs(v));
   for(let i=0;i<s.length;i++)s[i]/=pk;files.set(file,s);
 }
 const data=files.get(file);dur=Math.min(data.length/sr/rate,dur);
 if(voice)for(let i=Math.floor((at-.21)*sr);i<(at+dur+.42)*sr&&i<len;i++){
  const g=1-.51*Math.min(1,(i/sr-at+.21)*5,(at+dur+.42-i/sr)*2.45);
  L[i]*=g;R[i]*=g;
 }
 play(at,dur,gain,pan,(t,u)=>data[Math.floor(t*sr*rate)]*Math.min(1,(1-u)*14));
}
for(let i=0;i<14;i++)drum(i*.18,.095,70,.32);
for(let i=0;i<52;i++)drum(80+i*.195,.054,88,i%2?.35:-.35);
fx("sfx_bell",.04,.21,2);fx("sfx_furnace",1.84,.4,1.44);fx("sfx_sleigh",3,.32,2.93);
fx("santa_01",6.63,.46,6,0,1,true);fx("sfx_bell",14.71,.21,3);
fx("sfx_coin",21.91,.19,2.3);fx("sfx_coins",30,.212,2.5);fx("sfx_bell",37.07,.16,2);
fx("sfx_factory",42,.33,5);fx("sfx_unwrap",46.62,.26,2.6);
fx("santa_12",46.91,.49,5,0,1,true);
fx("sfx_furnace",51.85,.35,4.89);fx("sfx_furnace",56.5,.29,3.49,0,.83);
fx("santa_10",55.13,.49,4.7,0,1,true);fx("sfx_sleigh",60,.35,5);
fx("sfx_drop",63.72,.27,2);fx("sfx_unwrap",65.4,.26,2.88);
fx("sfx_bell",72.95,.23,3);fx("sfx_sleigh",91.1,.42,5);
fx("sfx_sleigh",97.2,.33,4.67,-.13,.92);fx("sfx_drop",102.17,.31,2);
fx("santa_laugh",104.68,.51,4,0,1,true);
for(let i=0;i<6;i++){let l=0;play(103.4+i*.68,1.41,.18,rand()*.62,t=>{l+=(rand()-l)*.11;return (l+sin(269*t)*exp(-10*t)+rand()*.29*(rand()>.81?1:0))*exp(-2.56*t)})}
const out=new Float32Array(len*2);
for(let j=0;j<len;j++){
 const fade=Math.min(1,(len-j)/sr/2.4);
 out[j*2]=.92*Math.tanh(L[j]*1.66)*fade;out[j*2+1]=.92*Math.tanh(R[j]*1.66)*fade;
}
fs.writeFileSync('production/winter-score.f32',Buffer.from(out.buffer));
