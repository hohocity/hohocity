export const doors=[
 ["lights","First light","Hit eight lanterns in 35 seconds."],
 ["ice","The frozen twelve","Cross twelve gates in a lap and a half."],
 ["bells","Seven chimes","Listen, then play back seven notes."],
 ["stag","The midnight circuit","Race through ten gates and return to the plaza."],
 ["finale","Christmas over Ho Ho City","Watch the sky light up with the basket’s 24-hour volume."]
] as const;
export const unlocked=(i:number,now=Date.now())=>now>=Date.UTC(2026,11,21+i);
export const salute=(v:number)=>6+Math.min(18,Math.floor(3*Math.log10(1+Math.max(0,v))));
