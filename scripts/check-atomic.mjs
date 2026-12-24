import assert from "node:assert/strict";
import {toHex} from "viem";
import {supportsAtomic,sendAtomic} from "../src/atomic.ts";
const account="0x"+"a".repeat(40),chainId=toHex(99901),hash="0x"+"1".repeat(64);
const calls=[{to:"0x"+"b".repeat(40),data:"0x11",value:0n},{to:"0x"+"c".repeat(40),data:"0x22",value:0n}];
let state="supported",chain=chainId,user=account,atomic=true,count=0;
const provider={request:async({method,params})=>{
 switch(method){
   case "wallet_getCapabilities":return {[chainId]:{atomic:{status:state}}};
   case "eth_chainId":return chain;
   case "eth_accounts":return [user];
   case "wallet_sendCalls":{
     count++;const [body]=params;
     assert.equal(body.atomicRequired,true);
     assert.equal(body.from,account);
     assert.deepEqual(body.calls,calls.map(c=>({...c,value:"0x0"})));
     return {id:"batch1"};
   }
   case "wallet_getCallsStatus":return {atomic,status:200,chainId,receipts:[{transactionHash:hash,status:"0x1"}]};
   default:throw Error("Unexpected request "+method);
 }
}};
const run=()=>sendAtomic(provider,account,calls,Date.now()+30000,id=>assert.equal(id,"batch1"));
assert.equal(await supportsAtomic(undefined,account),false);
state="ready";await assert.rejects(run,/cannot batch/);
state="supported";chain="0x1";await assert.rejects(run,/network/);
chain=chainId;user=calls[0].to;await assert.rejects(run,/Account/);
user=account;assert.equal(count,0);assert.equal(await run(),hash);
atomic=false;await assert.rejects(run,/Unverified/);assert.equal(count,2);
console.log("PASS atomic-only submission, chain, account and receipt checks. No fallback broadcast.");

const {cityFee,budgetAfterFee,charged,treasury}=await import("../src/cityFee.ts");
const {review,atomicCalls,verifySettlement}=await import("../src/wallet.ts");
for(let n=0n;n<10000n;n++)assert.ok(charged(budgetAfterFee(n))<=n);
assert.equal(cityFee(12345n),123n);
for(const [mode,side,held] of [["SACK","Mint",false],["Create","Buy",true]]){
 await assert.rejects(review({account,mode,side,held,amount:1000n,bps:100,symbol:"SACK",weights:[],atomic:false}),/atomic-capable/);
}
const ticket={account,call:calls[0],fees:[{token:calls[1].to,amount:20n}]};
const bundle=atomicCalls(ticket);
assert.equal(bundle.length,2);
assert.ok(bundle[1].data.toLowerCase().includes(treasury.toLowerCase().slice(2)));
await assert.rejects(verifySettlement(ticket,{status:"success",logs:[]}),/fee receipt/);
console.log("PASS fee rounding, mandatory atomic capabilities, recipient and missing-fee receipt rejection");
