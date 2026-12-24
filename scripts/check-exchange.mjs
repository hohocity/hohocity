import assert from "node:assert/strict";
import {decodeAbiParameters,parseAbiParameters,zeroAddress} from "viem";
import {order,minimum,split,route,six,router} from "../src/router.ts";
const bps=[1500,330,1270,4150,2050,700],v=100000000000000007n;
for(const bad of [[],bps.slice(1),[0,0,0,0,0,0],[-1,10001,0,0,0,0],[.5,9999.5,0,0,0,0]])assert.throws(()=>split(v,bad));
assert.throws(()=>minimum(10n,10000));
const parts=split(v,bps);
assert.equal(parts.reduce((a,b)=>a+b),v);
const fills=six.map(({a},i)=>{
  assert.equal(route(a,false).at(-1).intermediateCurrency,a);
  assert.equal(route(a,true).at(-1).intermediateCurrency,zeroAddress);
  return {token:a,input:parts[i],out:100n,min:minimum(100n,100),impact:null};
});
const buy=order(fills,false,444n);
assert.equal(buy.to,router);
assert.equal(buy.value,v);
function decode(tx){return decodeAbiParameters(parseAbiParameters("bytes,bytes[],uint256"),"0x"+tx.data.slice(10))}
const [commands,inputs,expiry]=decode(buy);
assert.equal(commands,"0x10101010101004");assert.equal(inputs.length,7);assert.equal(expiry,444n);
for(const [i,f] of fills.entries()){
  const [actions,params]=decodeAbiParameters(parseAbiParameters("bytes,bytes[]"),inputs[i]);
  assert.equal(actions,"0x070c0f");
  const spec=parseAbiParameters("address,uint256");
  assert.deepEqual(decodeAbiParameters(spec,params[1]),[zeroAddress,f.input]);
  assert.deepEqual(decodeAbiParameters(spec,params[2]).map(String).map(s=>s.toLowerCase()),[f.token,"99"]);
  const sell=order([f],true,444n);
  assert.equal(sell.value,0n);assert.equal(decode(sell)[0],"0x10");
}
assert.throws(()=>order(fills,true,444n));
console.log("Six pinned routes both ways, fractional weights, exact value conservation, settlement floors and atomic batch passed.");

import {assemble,label,held,assets} from "../src/seed.ts";
import {decodeFunctionData} from "viem";
import {seedAbi} from "../src/seed.ts";
import basket from "../src/basket.json" with {type:"json"};
const units=basket.map(l=>BigInt(l.units)),costs=units.map((n,i)=>i===5?n:101n);
assert.equal(basket.reduce((m,l,i)=>m|(Number(l.claim)<<i),0),95);
assert.equal(six.reduce((n,l)=>n+l.w,0),100);
assert.equal(six.find(l=>l.s==='IMG').w,10);
assert.equal(six.find(l=>l.s==='Troy').w,10);
assert.deepEqual(label("STAR"),["North Pole STAR","NPSTAR"]);
assert.throws(()=>label("x"));
assert.throws(()=>assemble("STAR",units.slice(1),costs,100,100n));
assert.throws(()=>assemble("STAR",units,costs,0,100n));
assert.throws(()=>assemble("",Array(8).fill(0n),Array(8).fill(0n),100,100n));
assert.equal(assemble("STAR",units,costs,100,100n).value,1000000n+7n*103n);
const built=decodeFunctionData({abi:seedAbi,data:held("STAR",units).data});
assert.equal(built.args[4],95n);
assert.deepEqual(built.args[2].map(a=>a.toLowerCase()),assets);
assert.deepEqual(built.args[3],units);
console.log("Checked launch recipe, ticker, wrapper caps, held-assets ABI and invalid orders.");

// A non-template launch with two weighted tokens and two reward currencies.
// Test the exact-output path and bitmap independently of the live catalog.
import {pathFor,extraAssets,customSeed,wrap} from "../src/catalog.ts";
import {pools} from "../src/router.ts";
import {keccak256,encodeAbiParameters} from "viem";
const kinetic=basket.find(x=>x.s==="KNTQ").a;
const listed=["Troy","BLOB","KNTQ"].map(symbol=>{
 const address=basket.find(x=>x.s===symbol).a;
 const hops=pools(address).map(p=>({...p,poolId:keccak256(encodeAbiParameters(parseAbiParameters("address,address,uint24,int24,address"),[p.currency0,p.currency1,p.fee,p.tickSpacing,p.hooks]))}));
 return {address,symbol,decimals:18,rewardAsset:symbol==="Troy"?zeroAddress:symbol==="BLOB"?kinetic:null,route:{hops}};
});
const picks=listed.slice(0,2);
assert.deepEqual(extraAssets(picks),[wrap,kinetic]);
assert.equal(pathFor(picks[1]).length,2);
const forged=structuredClone(picks[0]);forged.route.hops[0].hooks=zeroAddress;
assert.throws(()=>pathFor(forged));
const apiFetch=globalThis.fetch;
globalThis.fetch=async url=>Response.json({assets:listed.filter(l=>url.endsWith(l.address))});
try{
 const client={
   readContract:async({functionName,address})=>{
    const l=listed.find(t=>t.address===address)??{symbol:"WHYPE",decimals:18};return l[functionName];
   },
   simulateContract:async({args})=>({result:[args[0].exactAmount,1n]})
 };
 const attempt=(list,basis,manual)=>customSeed(client,list,basis,"SNOW",10n**17n,100,101n,999n,undefined,manual);
 const direct=await attempt(picks,[4500,5500],[2000000n,3000000n]);
 const decoded=decodeFunctionData({abi:seedAbi,data:direct.call.data});
 assert.equal(decoded.args[4],3n);
 assert.deepEqual(decoded.args[3],[3000000n,2000000n,1000000n,1000000n]);
 const single=await attempt(picks,[4500,5500]);
 assert.ok(single.call.value>0n&&single.call.value<=10n**17n&&!single.call.to);
 await assert.rejects(attempt([picks[1],picks[1]],[5000,5000]));
 await assert.rejects(attempt(picks,[10000,0]));
 await assert.rejects(attempt(picks,[7000,3000],[100n,3000000n]));
 const tooMany=Array.from({length:16},(_,i)=>({...picks[0],address:"0x"+String(i+1).padStart(40,"0")}));
 await assert.rejects(attempt(tooMany,Array(16).fill(625)));
 console.log("Catalog checks passed for pool identity, reward slots, sorted seed, held quantities, caps and leg limits.");
}finally{globalThis.fetch=apiFetch}

const {checkCredits}=await import("../src/wallet.ts");
const {toEventSelector,pad,toHex}=await import("viem");
const who=six[0].a,currency=six[1].a;
const transfer=(from,to,n)=>({address:currency,topics:[toEventSelector("Transfer(address,address,uint256)"),pad(from),pad(to)],data:toHex(n,{size:32})});
const received=transfer(zeroAddress,who,7n),required=[{token:currency,min:7n}];
checkCredits(who,[received],required);
for(const logs of [[],[transfer(who,zeroAddress,7n)],[received,transfer(who,zeroAddress,1n)],[{...received,address:who}],[transfer(zeroAddress,currency,7n)]]){
 assert.throws(()=>checkCredits(who,logs,required),/unverified/);
}
console.log("Settlement checks passed for missing, wrong-token, wrong-wallet and short net credits.");

