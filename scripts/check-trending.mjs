// Every trending coin and every composite on Montra right now: can it be bought here, and can a basket be made of it?
// Reads live listings, runs the site's own review step against the chain copy from "check-trades.mjs chain". Sends nothing.
import {parseEther} from "viem";
const endpoint="http://127.0.0.1:18699",net=global.fetch;
global.fetch=(input,o)=>{const u=String(input.url??input);return net(u.startsWith("https://rpc.montramarkets.xyz")?endpoint:input,o)};
const {review,pub}=await import("../src/wallet.ts"),{discover}=await import("../src/markets.ts"),{searchCatalog}=await import("../src/catalog.ts");
const account="0x00000000000000000000000000000000000c17e5",rpc=(method,params)=>pub.request({method,params});
await rpc("anvil_setBalance",[account,"0x"+parseEther("500").toString(16)]);
const what=process.argv[2]??"tokens",base={account,atomic:false,side:"Buy",bps:100,weights:[],amount:parseEther("0.05")};
const rows=[];
async function pool(list,fn,n=2){const q=list.slice();await Promise.all(Array.from({length:n},async()=>{while(q.length){const x=q.shift();const t0=Date.now();try{rows.push(["ok",x.label,await fn(x)??"",Date.now()-t0])}catch(e){rows.push(["NO",x.label,(e.shortMessage??e.message).split("\n")[0].slice(0,150),Date.now()-t0])}}}))}
const signal=AbortSignal.timeout(90000);
if(what==="baskets"){
 const {result}=await discover("token","",1,signal);const coins=[];
 for(const m of result.slice(0,16)){const l=(await searchCatalog(m.address)).find(x=>x.address===m.address);if(l&&!l.blocked)coins.push(l)}
 const sets=[[0,1],[2,3,4],[5,6,7,8],[0,3,6,9,10],[11,12,13],[1,4,7,10,12,14]].map(ix=>ix.map(i=>coins[i]).filter(Boolean)).filter(s=>s.length>1);
 await pool(sets.map(picks=>({picks,label:picks.map(p=>p.symbol).join("+")})),async({picks})=>{const w=Math.floor(10000/picks.length),weights=picks.map((_,i)=>i?w:10000-w*(picks.length-1));const t=await review({...base,amount:parseEther("0.2"),mode:"Create",symbol:"BLOB",ticker:"MIX",held:false,picks,weights});return t.action},2)
}else{
 const kind=what==="composites"?"composite":"token",{result}=await discover(kind,"",1,signal);
 await pool(result.map(m=>({...m,label:m.symbol})),async({label,...market})=>{const t=await review({...base,mode:"Token",symbol:market.symbol,market,viaBasket:kind==="composite"&&!market.pool});return t.brief?.find(b=>/impact|Receive/.test(b))})
}
for(const r of rows)console.log(...r);console.log(rows.filter(r=>r[0]==="ok").length+"/"+rows.length);
