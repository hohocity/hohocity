export type Report={wallet:string;sack:string;held:number;nice:boolean;block:string;tokens:string[]};

export function makeReport(wallet:string,block:string,sack:bigint,tokens:string[]):Report{
  const formatted=sack>0n&&sack<100000000000000n?"<0.0001":(Number(sack)/1e18).toLocaleString("en-US",{maximumFractionDigits:4});
  return {wallet,block,sack:formatted,nice:sack>0n||tokens.length>0,held:tokens.length,tokens};
}

// Shared composition for the browser download and the social crawler.
export function drawLedger(g:CanvasRenderingContext2D,background:CanvasImageSource,r?:Report){
  g.drawImage(background,0,0,1200,630);
  const shade=g.createLinearGradient(0,0,760,0);
  shade.addColorStop(0,"rgba(1,9,13,.64)");shade.addColorStop(.58,"rgba(2,8,13,.5)");shade.addColorStop(1,"rgba(3,8,11,0)");
  g.fillStyle=shade;g.fillRect(0,0,760,630);
  const base=g.createLinearGradient(0,482,0,630);
  base.addColorStop(0,"rgba(2,6,8,0)");base.addColorStop(1,"rgba(2,6,8,.8)");
  g.fillStyle=base;g.fillRect(0,482,1200,148);
  const gold="#ffd08b",white="#fff6e2",muted="#c0cfd0",mono="JetBrains Mono";
  const text=(s:string,y:number,size:number,color=white,font=mono,x=64,width=532)=>{
    g.fillStyle=color;g.font=size+'px "'+font+'"';g.fillText(s,x,y,width)
  };
  text("H O   H O   C I T Y     /     M O N T R A",73,17,gold);
  text(r?"Santa’s verdict":"Christmas on Montra",159,52,white,"Ledger Italic");
  text(r?(r.nice?"Nice List":"Naughty List"):"Ho Ho City",303,r&&!r.nice?119:149,r&&!r.nice?"#ff9676":gold,"Instrument Serif",58,535);
  if(r){
    text(r.wallet.slice(0,8)+" … "+r.wallet.slice(-6),366,26,white);
    text("SACK BALANCE",422,16,muted);
    text("BASKET TOKENS",422,16,muted,mono,343);
    text(r.sack,467,34,white,mono,64,248);
    text(r.held+" / 6",467,34,white,mono,343);
    text(r.tokens.length?r.tokens.join("  ·  "):"A lump of coal. For now.",513,18,gold);
  }else{
    text("The city where every trade",390,36,white,"Instrument Serif");
    text("brings Christmas to life.",432,36,white,"Instrument Serif");
  }
  text("HOHOCITY.XYZ",583,19,white);
  if(r)text("ELYSIUM   /   "+r.block,583,16,muted,mono,343);
}
export async function paintCard(canvas:HTMLCanvasElement,r?:Report){
  const art=new Image();art.src="/game/winter-ledger.jpg";
  const italic=new FontFace("Ledger Italic","url(/fonts/InstrumentSerif-Italic.ttf)");
  await Promise.all([art.decode(),italic.load(),document.fonts.load('400 42px "Instrument Serif"'),document.fonts.load('500 18px "JetBrains Mono"')]);
  document.fonts.add(italic);
  canvas.width=1200;canvas.height=630;
  drawLedger(canvas.getContext("2d")!,art,r);
}
