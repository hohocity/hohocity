// Touch look. A slow drag aims, a quick swipe turns: one fast swipe across the right side of a phone is a full circle.
// Touch events arrive unevenly, so the turn is spread over the next few frames, and a flick glides to a stop.
const clamp=(x:number,a:number,b:number)=>Math.min(b,Math.max(a,x));
const ramp=(x:number,a:number,b:number)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t)};

export class Look{
  held=false;
  private x=0;private y=0;          // turn still to be shown, radians
  private vx=0;private vy=0;        // glide, radians per second
  private speed=0;                  // finger, px per ms
  private trail:{t:number;x:number;y:number}[]=[];
  private last=0;
  private still:boolean;
  constructor(still=false){this.still=still}
  start(t:number){this.held=true;this.vx=this.vy=this.speed=0;this.trail=[];this.last=t}
  move(dx:number,dy:number,t:number,width:number){
    if(!this.held)return;
    const dt=clamp(t-this.last,4,40);this.last=t;
    this.speed+=(Math.hypot(dx,dy)/dt-this.speed)*.45;
    const turn=2*Math.PI/clamp(width*.42,230,380);
    const gain=turn*(.42+.58*ramp(this.speed,.12,.85));
    const ax=dx*gain,ay=dy*Math.min(gain,turn*.62)*.62;
    this.x+=ax;this.y+=ay;
    this.trail.push({t,x:ax,y:ay});
    while(this.trail.length&&t-this.trail[0].t>90)this.trail.shift();
  }
  end(t:number){
    if(!this.held)return;
    this.held=false;
    // A finger that rested before lifting meant to stop.
    if(this.still||t-this.last>60||this.trail.length<2)return;
    const time=Math.max(24,t-this.trail[0].t)/1000;
    const vx=this.trail.reduce((s,p)=>s+p.x,0)/time,vy=this.trail.reduce((s,p)=>s+p.y,0)/time;
    if(Math.hypot(vx,vy)<1.2)return;
    this.vx=clamp(vx,-9,9)*.55;this.vy=clamp(vy,-3,3)*.35;
  }
  cancel(){this.held=false;this.x=this.y=this.vx=this.vy=0;this.trail=[]}
  /** the turn to apply this frame */
  step(dt:number){
    if(!this.held&&(this.vx||this.vy)){
      this.x+=this.vx*dt;this.y+=this.vy*dt;
      const drag=Math.exp(-dt*5);this.vx*=drag;this.vy*=drag;
      if(Math.hypot(this.vx,this.vy)<.04)this.vx=this.vy=0;
    }
    const k=1-Math.exp(-dt*34),x=this.x*k,y=this.y*k;
    this.x-=x;this.y-=y;
    return {x,y};
  }
}
export const look=new Look(typeof matchMedia!=="undefined"&&matchMedia("(prefers-reduced-motion: reduce)").matches);
