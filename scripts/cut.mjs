import {spawnSync} from "node:child_process";
import fs from "node:fs";
let subs='[Script Info]\nScriptType: v4.00+\nPlayResX: 1920\nPlayResY: 900\nScaledBorderAndShadow: yes\nWrapStyle: 2\n\n[V4+ Styles]\nFormat: Name,Fontname,Fontsize,PrimaryColour,SecondaryColour,OutlineColour,BackColour,Bold,Italic,Underline,StrikeOut,ScaleX,ScaleY,Spacing,Angle,BorderStyle,Outline,Shadow,Alignment,MarginL,MarginR,MarginV,Encoding\n';
for(const [name,font,size,colour,stroke,shadow,space] of [
 ["Title","Instrument Serif",184,"&H00E6F5FF",1.2,4,7],["Gold","Instrument Serif",92,"&H00B1DBFF",1.4,2.4,0],
 ["Line","Inter",36,"&H00F4FAFF",1,2,0],["Label","JetBrains Mono",24,"&H00A0D6FF",.8,1,4],
 ["Label2","JetBrains Mono",20,"&H00E6F5FF",.7,1,2.2]
])subs+=['Style: '+name,font,size,colour,'&H00FFFFFF','&H800D0805','&H65060303',0,0,0,0,100,100,space,0,1,stroke,shadow,4,0,0,0,1].join(',')+'\n';
subs+='\n[Events]\nFormat: Layer,Start,End,Style,Name,MarginL,MarginR,MarginV,Effect,Text\n';
const time=s=>'0:'+String(Math.floor(s/60)).padStart(2,'0')+':'+(s%60).toFixed(2).padStart(5,'0');
function text(a,b,style,params,text,z=5){subs+='Dialogue: '+z+','+time(a)+','+time(b)+','+style+',,0,0,0,,{'+params+'}'+text+'\n'}
const bs=String.fromCharCode(92);
function title(a,b,over,under){
 text(a,b,'Title',bs+'an5'+bs+'pos(960,443)'+bs+'blur1'+bs+'fad(540,605)'+bs+'fsp4'+bs+'t(0,4250,'+bs+'fsp15)','HO HO {'+bs+'i1'+bs+'1c&HA1D9FF&}HOLD');
 text(a+.14,b,'Label',bs+'an5'+bs+'pos(960,298)'+bs+'fad(380,560)',over);
 text(a+.43,b,'Line',bs+'an5'+bs+'pos(960,589)'+bs+'fad(480,540)',under);
}
function caption(a,b,head,lead,sub,x=98){
 for(let [offset,y,style,s] of [[0,606,"Label",head],[.09,685,"Gold",lead],[.18,772,"Line",sub]]){
  if(s)text(a+offset,b,style,bs+'an4'+bs+'move('+(x-22)+','+y+','+x+','+y+',0,576)'+bs+'fad(255,270)',s);
 }
 text(a,b,"Line",bs+'an7'+bs+'pos('+x+',637)'+bs+'p1'+bs+'bord0'+bs+'shad0'+bs+'1c&H8DCAFE&'+bs+'fad(320,320)',"m 0 0 l 90 0 90 2 0 2");
}
title(6.04,10.84,"MONTRA   /   THE NORTH POLE","A Christmas town powered by live trades");
caption(11,14.9,"THE SQUARE","Follow the lights","Explore on foot or switch to Watch mode.");
caption(15.03,18,"THE TRADING HALL","Step inside SACK Exchange","");
caption(18.09,21.92,"SANTA’S SACK   /   #44","A basket you can trade","Choose SACK or build a composite of your own.");
caption(42.14,48.89,"01   /   TOY FACTORY","Mint a share","Six ingots ride the belt. The workshop packs your SACK.");
caption(49.54,54.39,"02   /   THE FOUNDRY","A token burn rolls in","An elf takes the night shift.");
caption(54.58,59.82,"MONTRA   /   BUYBACK BURN","Santa takes the shovel","");
caption(60.06,64.9,"03   /   HOLDER HILL","Special delivery","A basket token buy of $10 or more sends out the sleigh.");
caption(65,68.87,"04   /   THE TREE","Harvest rewards","Gifts rain down for SACK holders.");
text(42.14,68.85,"Label2",bs+'an9'+bs+'pos(1820,66)'+bs+'fad(280,300)',"STAGED GAMEPLAY   /   EVENT PREVIEW");
caption(69.07,72.96,"MARKET LANE","Stay after the trade","Find lost freight, ring the bells or race down Sled Hill.");
caption(73,75.94,"THE PAVILION","Look for Santa’s Sack","");
caption(76.02,79.89,"CARNIVAL ROW","Take the high seat","Drag to look around the Ferris wheel.");
caption(80.03,82.99,"AURORA LINE","Window seat","");
caption(83.23,86.93,"ENGINE   /   44","Switch the view","Press F to ride outside.");
caption(87,90.88,"THE OUTER LOOP","One lap around town","");
caption(91.06,96.67,"SLEIGH MAIL","Your turn to fly","Five targets. Time the drop above each roof.");
caption(97.08,102.52,"NORTH POLE AIR MAIL","Wait for the ring","Press E to release the parcel.");
title(103.24,109.95,"A MONTRA COMPOSITES GAME","Play in your browser    /    Find SACK Exchange in the square");
text(105.44,109.77,"Label2",bs+"an5"+bs+"pos(960,793)"+bs+"fad(500,430)","SANTA’S SACK    /    MONTRA COMPOSITE 44");
fs.writeFileSync("production/titles.ass",subs);
fs.mkdirSync("production/type",{recursive:true});for(const name of fs.readdirSync("public/fonts"))if(name.endsWith(".ttf"))fs.copyFileSync("public/fonts/"+name,"production/type/"+name);
const clips=[["steam",2],["flame",1],["antlers",3],["roofs",5],["dawn",4],["facade",3],["inside",4],["terminal",20],["toys",7.5],["cart",5],["forge",5.5],["santa",5,2.25],["gifts",4],["market",4],["vault",3],["wheel",4],["windows",3],["locomotive",3],["rail",5],["flight",6],["delivery",6,.75],["end",7]];
const args=["-hide_banner","-y","-loglevel","warning","-filter_complex_threads","5"],fx=[];
const trans={1:"hblur",3:"smoothup",5:"zoomin",8:"smoothleft",10:"fadewhite",12:"hblur",14:"circleopen",16:"squeezeh",18:"smoothup",20:"fadewhite"};
let cuts="",total=0;
for(const [i,[file,d,start=0]] of clips.entries()){
 args.push("-threads","1","-i","production/rushes/"+file+".mp4");
 const overlap=trans[i]?.25:0,count=d*24;
 let op="["+i+":v]trim=start_frame="+Math.round(start*24)+":end_frame="+Math.round((start+d)*24)+",setpts=PTS-STARTPTS";
 if(overlap)op+=",setpts=PTS*"+(d+overlap)+"/"+d+",fps=24,tpad=stop_mode=clone:stop_duration=0.25,trim=end_frame="+(count+6);
 op+=",setsar=1,settb=1/24,setpts=N,format=yuv444p";
 if(i===0)op+=",fade=in:d=0.25";
 if(i===2||i===6)op+=",fade=out:st="+(d-.27)+":d=0.27";
 if(i===3)op+=",fade=in:d=0.34";
 if(file==="end")op+=",fade=out:st=5.4:d=1.6";
 fx.push(op+"[v"+i+"]");
 total+=d;
}
for(let i=0;i<clips.length;i++){
 if(trans[i]){
  fx.push("[v"+i+"][v"+(i+1)+"]xfade=transition="+trans[i]+":duration=0.25:offset="+clips[i][1]+",settb=1/24,setpts=N[x"+i+"]");
  cuts+="[x"+i+"]";i++;
 }else cuts+="[v"+i+"]";
}
console.log("Picture duration",total);
fx.push(cuts+"concat=n="+(clips.length-Object.keys(trans).length)+":v=1:a=0,fps=24,format=yuv420p,eq=saturation=1.08:contrast=1.025:gamma=1.058,drawbox=color=0x020a11@0.37:t=fill:enable='between(t,6,10.95)+gte(t,103)'[bg]");
fx.push("color=c=0x020a11:size=1920x900:r=24:d=0.042,format=yuva420p,geq=lum='lum(X,Y)':cb='cb(X,Y)':cr='cr(X,Y)':a='173*clip((Y/H-0.47)*2.1,0,1)*clip((1.1-X/W)*1.25,0,1)'[shade]");
fx.push("[bg][shade]overlay=enable='between(t,11,21.99)+between(t,42,102.99)',ass=production/titles.ass:fontsdir=production/type,format=yuv420p[final]");
fs.writeFileSync('production/cut.ffgraph',fx.join(';\n'));
args.push("-i","production/Above-the-Chimneys.wav","-/filter_complex","production/cut.ffgraph","-map","[final]","-map",clips.length+":a","-c:v","libx264","-crf","17","-preset","veryfast","-threads","8","-colorspace","bt709","-color_trc","bt709","-color_primaries","bt709","-af","volume=-1.65dB","-c:a","aac","-b:a","256k","-movflags","+faststart","-metadata","title=HO HO HOLD | The North Pole","-t","110","production/HO-HO-HOLD-Launch.mp4");
if(process.env.TITLES)process.exit(0);
const proc=spawnSync('ffmpeg',args,{stdio:['ignore','inherit','inherit']});process.exitCode=proc.status??1;
