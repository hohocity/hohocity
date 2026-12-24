import {COLLIDERS,TRUNKS,height,onStreet} from "./world";
import {outings} from "./outings";

// One reverse shortest-path tree per destination. Moving off the line
// picks a new branch without searching again each minimap frame.
const R=80,N=2*R+1,L=N*N;
const cost=new Uint8Array(L),next=new Int32Array(L),dist=new Float32Array(L);
const id=(x:number,z:number)=>Math.round(x)+R+(Math.round(z)+R)*N;
const X=(n:number)=>n%N-R,Z=(n:number)=>Math.floor(n/N)-R;
let initialized=false,goal=-1;
function streets(){
 for(let i=0;i<L;i++){
   const x=X(i),z=Z(i),r=Math.hypot(x,z);
   if(r<7.1||r>78)continue;
   cost[i]=onStreet(x,z)?10:15;
 }
 for(const {c:[x,y,z],half:[w,h,d],yaw} of COLLIDERS){
   const a=Math.cos(yaw),b=Math.sin(yaw),r=Math.ceil(w+d+1);
   for(let u=Math.max(-R,Math.floor(x-r));u<=Math.min(R,x+r);u++)
    for(let v=Math.max(-R,Math.floor(z-r));v<=Math.min(R,z+r);v++){
      if(Math.abs((u-x)*a-(v-z)*b)>w+.57||Math.abs((u-x)*b+(v-z)*a)>d+.57)continue;
      const g=height(u,v);
      if(y+h>g+.22&&y-h<g+1.82)cost[id(u,v)]=0;
    }
 }
 for(const {x,z,s} of TRUNKS){
   for(let u=Math.floor(x)-1;u<=x+2;u++)for(let v=Math.floor(z)-1;v<=z+2;v++)
    if(Math.abs(u)<R&&Math.abs(v)<R&&Math.hypot(x-u,z-v)<.65+.29*s)cost[id(u,v)]=0;
 }
 for(const x of [-3.2,-1.6])for(const z of [-17.6,-15])for(let u=-4;u<0;u++)for(let v=-19;v<=-13;v++)
   if(Math.abs(x-u)<.88&&Math.abs(z-v)<1.39)cost[id(u,v)]=0;
 initialized=true;
}
function nearest(x:number,z:number,reachable:boolean){
 let best=-1,d=Infinity;
 for(let r=0;r<=14;r++){
   for(let u=Math.round(x)-r;u<=Math.round(x)+r;u++)for(let v=Math.round(z)-r;v<=Math.round(z)+r;v++){
     const i=id(u,v);
     if(Math.abs(u)>R||Math.abs(v)>R||!cost[i]||reachable&&!Number.isFinite(dist[i]))continue;
     const n=(u-x)**2+(v-z)**2;
     if(n<d){d=n;best=i}
   }
   if(d<(r+.5)**2)break;
 }
 return best;
}
function build(target:number){
 goal=target;next.fill(-1);dist.fill(Infinity);if(goal<0)return;
 // Integer edge costs allow a compact bucket queue.
 const bins:number[][]=[[goal]];dist[goal]=0;
 for(let k=0;k<bins.length;k++){
   const bin=bins[k];if(!bin)continue;
   for(const i of bin){
     if(dist[i]!==k)continue;
     for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++){
       const j=i+a+b*N;
       if(!cost[j]||!cost[i+a]||!cost[i+b*N])continue;
       const n=k+cost[j]+(a&&b?5:0);
       if(n>=dist[j])continue;
       dist[j]=n;next[j]=i;(bins[n]??=[]).push(j);
     }
   }
 }
}
export function walkingLine(x:number,z:number){
 if(!outings.guide)return [];
 if(!initialized)streets();
 const t=nearest(outings.beacon.x,outings.beacon.z,false);
 if(goal!==t)build(t);
 if(t<0)return [];
 const line:number[][]=[];
 for(let i=nearest(x,z,true);i>=0;i=next[i])line.push([X(i),Z(i)]);
 return line;
}
export function paintRoute(g:CanvasRenderingContext2D,x:number,z:number,zoom:number,big:boolean){
 const line=walkingLine(x,z);if(!line.length)return;
 g.save();g.lineJoin=g.lineCap="round";g.beginPath();g.moveTo(x,z);
 for(const [u,v] of line)g.lineTo(u,v);
 g.strokeStyle="#100824";g.lineWidth=(big?9:6)/zoom;g.stroke();
 g.lineWidth=(big?5.7:3.6)/zoom;g.strokeStyle="#ca88ff";g.stroke();
 g.setLineDash([2/zoom,14/zoom]);g.lineDashOffset=-performance.now()*.022/zoom;
 g.lineWidth=1.8/zoom;g.strokeStyle="#fff7ff";g.stroke();g.restore();
}
