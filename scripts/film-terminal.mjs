import {chromium} from 'playwright-core';
import {createServer} from 'vite';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import fs from "node:fs";
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
const server=await createServer({server:{host:'127.0.0.1',port:5237,hmr:false,watch:null},logLevel:"error"});
try{
 await server.listen();
 const page=await browser.newPage();
 await page.goto(server.resolvedUrls.local[0]+"404.html");
 await page.evaluate(async()=>{
   const c=document.createElement('canvas');c.width=1920;c.height=900;
   const g=c.getContext("2d",{alpha:false});
   await Promise.all([["ser","InstrumentSerif-Regular"],["ital","InstrumentSerif-Italic"],["code","JetBrainsMono"],["sans","Inter"]].map(async([face,name])=>{
    const f=await new FontFace(face,"url(/fonts/"+name+".ttf)").load();document.fonts.add(f);
   }));
   const imgs=await Promise.all(["sack","token","split","search","create"].map(async s=>{const im=new Image();im.src="/production/rushes/ui-"+s+".png";await im.decode();return im}));
   const chapters=[
    ["SACK","Six tokens.","One share.","Buy with HYPE, mint with assets","or redeem for the underlying tokens."],
    ["MARKET LANE","Choose a stall.","Trade a token.","Read the candles. Review the quote,","fees and slippage before signing."],
    ["CUSTOM SPLIT","Set the mix.","Keep the tokens.","Adjust the weights to 100%.","Buy the basket in one transaction."],
    ["CREATE","Search Montra.","Pick your assets.","Match the contract address.","Reward assets count toward 16 slots."],
    ["CREATE","Name it.","Launch it.","Fund with HYPE or use your holdings.","Review the seed and gas in your wallet."]
   ];
   const ease=x=>{x=Math.min(1,Math.max(0,x));return x*x*(3-2*x)};
   window.compose=f=>{
     const t=f/24,i=t<12?Math.floor(t/4):t<15?3:4,d=t-[0,4,8,12,15][i],len=[4,4,4,3,5][i],a=d/len;
     const b=g.createRadialGradient(1350,260,150,1110,320,1350);
     b.addColorStop(0,'#184842');b.addColorStop(.61,'#0a2427');b.addColorStop(1,'#040d16');g.fillStyle=b;g.fillRect(0,0,1920,900);
     for(let j=0;j<8;j++){g.strokeStyle="rgba(242,196,128,.102)";g.lineWidth=j===4?2:1;g.beginPath();g.ellipse(1650,522,953+62*j,431+43*j,-.27+t*.009,0,Math.PI*2);g.stroke()}
     for(let j=0;j<205;j++){
       const x=(j*997+t*6+30*Math.sin(t*.3+j*2))%1920,y=(j*377+t*(5+j%21))%900;
       g.fillStyle="rgba(253,218,156,"+(.2+.16*Math.cos(t+j))+")";g.beginPath();g.arc(x,y,.4+j%3*.47,0,Math.PI*2);g.fill();
     }
     const r=ease(d/.44),out=ease((d-len+.21)/.21);
     const [series,title,accent,row,r2]=chapters[i];
     const gold="#f8c886",ivory="#fff6df";
     g.save();g.translate(107+63*(r-1)-60*out,0);g.globalAlpha=r*(1-out);
     g.font="23px code";g.fillStyle=gold;g.fillText("0"+(i+1)+"    /    "+series,0,217);
     g.fillRect(0,251,83+116*a,2);
     g.font="104px ser";g.fillStyle=ivory;g.fillText(title,0,396,703);
     g.font="111px ital";g.fillStyle=gold;g.fillText(accent,0,506,703);
     g.font="30px sans";g.fillStyle="#deebe3";g.fillText(row,1,611);g.fillText(r2,1,660);
     g.restore();
     const im=imgs[i];
     g.save();g.translate(1357+(1-r)*606-out*62,447+Math.sin(t)*11);g.rotate(.032-.057*a);g.globalAlpha=(1-out)*r;
     const zoom=1+.056*a;g.scale(zoom,zoom);
     g.shadowColor="#000c";g.shadowBlur=70;g.shadowOffsetY=35;g.fillStyle="#0a1617";g.beginPath();g.roundRect(-464,-343,928,686,21);g.fill();g.shadowBlur=0;g.shadowColor="transparent";
     g.strokeStyle="#dbb676";g.lineWidth=2;g.stroke();g.clip();
     let x=0,y=0,w=im.width,h=im.height;
     if(i===1){w=960;h=750;y=im.height-770-116*(1-a)}
     if(i===2){x=970;y=64;w=754;h=585}
     if(i===3){x=38;y=203+a*135;w=901;h=699}
     if(i===4){x=975;y=137+186*a;w=741;h=582}
     g.drawImage(im,x,y,w,h,-462,-341,924,682);
     g.restore();
     g.fillStyle="#8ea69d";g.font="17px code";g.fillText("S A C K   E X C H A N G E     /     E L Y S I U M    9 9 9 0 1",109,823);
     return c.toDataURL("image/jpeg",.974).split(",")[1]
   };
 });
 const ff=spawn("ffmpeg",["-y","-loglevel","error","-f","image2pipe","-vcodec","mjpeg","-framerate","24","-i","pipe:0","-c:v","libx264","-preset","veryfast","-threads","6","-crf","14","-pix_fmt","yuv420p","production/rushes/terminal.mp4"],{stdio:["pipe","ignore","inherit"]});
 const done=once(ff,"exit");
 for(let i=0;i<480;i++){
   const raw=Buffer.from(await page.evaluate(x=>compose(x),i),"base64");
   if([48,146,237,315,431].includes(i))fs.writeFileSync("shots/terminal-"+i+".jpg",raw);
   if(!ff.stdin.write(raw))await once(ff.stdin,"drain");
 }
 ff.stdin.end();console.log(await done);
}finally{await browser.close();await server.close()}
