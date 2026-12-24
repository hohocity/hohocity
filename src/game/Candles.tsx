import {useEffect,useRef,useState} from "react";
import {createChart,CandlestickSeries,HistogramSeries,LineSeries,ColorType,CrosshairMode,type UTCTimestamp} from "lightweight-charts";
import {marketData,type Market} from "../markets";

type Row={t:number;open:string;close:string;high:string;low:string;volumeQuote?:string;volumeHype?:string;trades:number};
type Bar={time:UTCTimestamp;open:number;high:number;low:number;close:number;volume:number};
const num=(x:number)=>x.toLocaleString("en-US",{maximumSignificantDigits:6});
const green="#23cc9b",red="#fb5c72";
export default function Candles({market:m}:{market:Market}){
 const el=useRef<HTMLDivElement>(null),fit=useRef(()=>{});
 const [period,periodSet]=useState("1h"),[bars,set]=useState<Bar[]>([]),[hover,select]=useState<Bar>(),[status,label]=useState("Loading history");
 const [avg,ma]=useState(true);
 const symbol=m.quote??"quote";
 useEffect(()=>{
   let active=true,tm=0;
   const controller=new AbortController();
   set([]);select(undefined);label("Loading history");
   const pull=async()=>{
     try{
       const response=await marketData<{candles:Row[]}>((m.kind==="token"?"tokens/":"composites/")+m.address+"/candles?interval="+period,AbortSignal.any([controller.signal,AbortSignal.timeout(11000)]));
       const bins=new Map<number,Bar>();
       for(const r of response.candles){
        const [o,h,l,c]=[r.open,r.high,r.low,r.close].map(Number);
        if(![o,h,l,c].every(n=>Number.isFinite(n)&&n>0)||l>Math.min(o,c)||h<Math.max(o,c)||!Number.isSafeInteger(r.t)||r.t>Date.now()+2000)continue;
        const volume=Number(r.volumeHype??r.volumeQuote??0)/10**(m.quoteDecimals??18);
        bins.set(r.t,{time:Math.floor(r.t/1000) as UTCTimestamp,open:o,high:h,low:l,close:c,volume:Number.isFinite(volume)?volume:0});
       }
       const series=[...bins.values()].sort((a,b)=>a.time-b.time);
       if(active){set(series);label(series.length?"":"No reported trades for this period")}
     }catch{if(active)label("History unavailable · retrying")}
     if(active)tm=window.setTimeout(pull,15000);
   };
   void pull();return ()=>{active=false;clearTimeout(tm);controller.abort()};
 },[m.address,m.kind,m.quoteDecimals,period]);
 const graph=useRef<((data:Bar[],avg:boolean)=>void)|null>(null);
 useEffect(()=>{
  const host=el.current!;
  const chart=createChart(host,{autoSize:true,layout:{background:{type:ColorType.Solid,color:"#0a151d"},textColor:"#9bafbf",fontSize:11,attributionLogo:true},
    grid:{vertLines:{color:"#162732"},horzLines:{color:"#1b2b35"}},crosshair:{mode:CrosshairMode.Normal},
    rightPriceScale:{borderColor:"#223540",scaleMargins:{top:.1,bottom:.26}},timeScale:{timeVisible:true,secondsVisible:false,borderColor:"#223540",rightOffset:3},
    localization:{priceFormatter:num}});
  const candles=chart.addSeries(CandlestickSeries,{upColor:green,wickUpColor:green,downColor:red,wickDownColor:red,borderVisible:false});
  const volume=chart.addSeries(HistogramSeries,{priceScaleId:"volume",lastValueVisible:false,priceLineVisible:false,priceFormat:{type:"volume"}});
  volume.priceScale().applyOptions({scaleMargins:{top:.83,bottom:0}});
  const line=chart.addSeries(LineSeries,{color:"#f2b768",lineWidth:1,priceLineVisible:false,lastValueVisible:false,crosshairMarkerVisible:false});
  let data:Bar[]=[],fresh=true;
  chart.subscribeCrosshairMove(e=>select(e.logical!=null?data[Math.round(e.logical)]:undefined));
  fit.current=()=>chart.timeScale().fitContent();
  graph.current=(rows,show)=>{
   if(!rows.length){fresh=true;data=[];candles.setData([]);volume.setData([]);line.setData([]);return}
   data=rows;
   const prec=Math.min(14,Math.max(2,5-Math.floor(Math.log10(rows.at(-1)!.close))));
   candles.applyOptions({priceFormat:{type:"price",precision:prec,minMove:10**-prec}});
   candles.setData(rows);
   volume.setData(rows.map(b=>({time:b.time,value:b.volume,color:b.close>=b.open?"#21bf9680":"#f6577277"})));
   let sum=0;
   line.setData(show?rows.map((b,i)=>{sum+=b.close-(rows[i-20]?.close??0);return {time:b.time,value:sum/20}}).slice(19):[]);
   if(fresh){chart.timeScale().setVisibleLogicalRange({from:rows.length-Math.max(7,Math.min(75,rows.length+2)),to:rows.length+3});fresh=false}
  };
  return ()=>{graph.current=null;chart.remove()};
 },[]);
 useEffect(()=>graph.current?.(bars,avg),[bars,avg]);
 const b=hover??bars.at(-1),last=bars.at(-1);
 // Only compare observed candles. Thin markets can have gaps between trades.
 const windowBars=bars.slice(-24);
 const low=Math.min(...windowBars.map(r=>r.low)),high=Math.max(...windowBars.map(r=>r.high));
 const move=last?(last.close/windowBars[0].open-1)*100:0;
 return <div className="candle" data-ready={!!b}>
  {last&&<div className="market-snapshot">
    <div><span>Last close · {symbol}</span><b>{num(last.close)}</b></div>
    <div><span>{windowBars.length} {windowBars.length===1?"bar":"bars"} · {period}</span><b className={move<0?"neg":"pos"}>{move>0?"+":""}{move.toFixed(2)}%</b></div>
    <div className="price-range">
      <span>Low <b>{num(low)}</b></span><span>High <b>{num(high)}</b></span>
      <i><em style={{left:(high>low?(last.close-low)/(high-low)*100:50)+"%"}}/></i>
    </div>
  </div>}
  {last&&bars.length<3&&<small>Only {bars.length} reported {bars.length===1?"candle":"candles"} for this interval. Pool history is limited.</small>}
  <div className="chart-tools"><strong>{m.symbol} / {symbol}</strong>{["1m","5m","1h","1d"].map(n=><button key={n} aria-pressed={period===n} onClick={()=>periodSet(n)}>{n}</button>)}
   <button aria-pressed={avg} onClick={()=>ma(!avg)}>MA20</button><button onClick={()=>fit.current()}>Fit</button></div>
  <div className="ohlc">{b&&[["O",b.open],["H",b.high],["L",b.low],["C",b.close],["Vol",b.volume]].map(([s,v])=><span key={s}>{s} <b style={{color:b.close>=b.open?green:red}}>{num(+v)}</b></span>)}</div>
  <div ref={el} className="market-chart" aria-label={m.symbol+" price and volume"}/>
  <small>{status&&<strong>{status} · </strong>}{b&&new Date(b.time*1000).toISOString().slice(0,16).replace("T"," ")+" UTC"} · Montra {m.kind==="composite"?"pool":""} · <a href="https://www.tradingview.com/" target="_blank" rel="noreferrer">Lightweight Charts™ © 2026 TradingView, Inc.</a></small>
 </div>;
}
