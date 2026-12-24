// Check release parity over the public endpoints. No SSH or wallet access.
import {readFileSync} from "node:fs";
import basket from "../src/basket.json" with {type:"json"};
import config from "../src/elysium.json" with {type:"json"};
import feed from "../server/config.json" with {type:"json"};
const site=process.env.TOWN_URL||"https://hohocity.xyz/";
const api=(new URL(site).protocol==="https:"?new URL(site).origin:"https://hohocity.xyz")+"/api/np";
async function get(url){
  const res=await fetch(url,{cache:"no-store",signal:AbortSignal.timeout(15000)});
  if(!res.ok)throw Error(url+" HTTP "+res.status);
  return url===site?res.text():res.json();
}
function check(ok,label,evidence=""){
  console.log(ok?"PASS":"FAIL",label,evidence);
  if(!ok)process.exitCode=1;
}
const bundle=html=>html.match(/src="(\/assets\/index-[^"]+\.js)"/)?.[1];
const local=bundle(readFileSync("dist/index.html","utf8"));
const matches=legs=>legs?.length===basket.length&&basket.every(b=>legs.some(l=>l.a?.toLowerCase()===b.a&&l.s===b.s&&l.w===b.w&&!!l.reward===b.reward&&l.claim===b.claim));
check(feed.sack===config.sack&&matches(feed.legs)&&basket.every((l,i)=>l.units===feed.legs[i].units),"Local feed and game match");
const [html,state,events]=await Promise.all([get(site),get(api+"/state"),get(api+"/events?after=0")]);
check(!!local&&bundle(html)===local,"Host serves current build",[bundle(html),local]);
check(state.sack?.address?.toLowerCase()===config.sack,"Public SACK binding",state.sack?.address??"absent");
check(matches(state.legs),"Public recipe",state.legs?.map(l=>l.s+" "+l.w).join(", "));
const now=Date.now();
check(Number.isFinite(state.at)&&Math.abs(now-state.at)<90000,"Feed status updated within 90 seconds");
check(Number.isFinite(events.tradesAt)&&Math.abs(now-events.tradesAt)<45000,"All six markets checked within 45 seconds",events.tradesAt??"missing timestamp");
for(const [key,title] of [["logsAt","Burn logs"],["sackAt","SACK activity"]]){
  check(Number.isFinite(events[key])&&Math.abs(now-events[key])<45000,title+" checked within 45 seconds",events[key]??"missing timestamp");
}
const old=events.events.filter(e=>!Number.isSafeInteger(e.t)||e.t>now+2000||e.t<now-50000);
check(!old.length,"Recent event window",old.length+" stale or invalid events of "+events.events.length);

