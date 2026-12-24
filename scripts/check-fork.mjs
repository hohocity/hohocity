// Local Anvil only. Generate an ephemeral development account on the fork.
// Do not allow RPC writes to leave loopback, even if client defaults change.
import {encodeFunctionData,createWalletClient,http,parseEther,parseAbi,zeroAddress} from "viem";
import {generatePrivateKey,privateKeyToAccount} from "viem/accounts";
import {six} from "../src/router.ts";
import {searchCatalog} from "../src/catalog.ts";
import assert from "node:assert/strict";
const endpoint="http://127.0.0.1:18549";
const network=global.fetch;
global.fetch=async(input,options)=>{
 const u=new URL(typeof input==="string"?input:input.url??input);
 if(u.origin==="https://api.montramarkets.xyz"&&/^\/api\/composites\/(?:assets|0x[a-f0-9]{40})$/.test(u.pathname)&&(!options?.method||options.method==="GET"))return network(input,options);
 if(u.origin!=="https://rpc.montramarkets.xyz"&&u.origin!==endpoint)throw Error("Unexpected transport "+u.origin);
 return network(endpoint,options);
};
const {treasury}=await import("../src/cityFee.ts");
const mod=await import("../src/wallet.ts");
const {pub,elysium,review,balance,SACK_ADDRESS:sack}=mod;
const rpc=(method,params=[])=>pub.request({method,params});
const version=await rpc("web3_clientVersion");assert.match(version,/anvil/i);
const a=privateKeyToAccount(generatePrivateKey()),account=a.address;
const wc=createWalletClient({account:a,chain:elysium,transport:http(endpoint)});
await rpc("anvil_setBalance",[account,"0x"+parseEther("50").toString(16)]);
await rpc("anvil_setBlockTimestampInterval",[1]);
await rpc("evm_mine");
const start=await rpc("evm_snapshot");
console.log("Local",version.slice(0,28),await pub.getBlockNumber());
const gasPayer=privateKeyToAccount(generatePrivateKey());
let testCode;
async function executeBatch(t){
 if(!testCode){
   const {default:solc}=await import("solc");
   const content='pragma solidity 0.8.30; contract Fixture { receive() external payable {} function batch(address[] calldata targets,bytes[] calldata args) external {require(msg.sender==address(bytes20(hex"'+gasPayer.address.slice(2)+'"))); for(uint i;i<targets.length;i++){(bool ok,)=targets[i].call(args[i]); require(ok);}}}';
   const compiled=JSON.parse(solc.compile(JSON.stringify({language:"Solidity",sources:{"Fixture.sol":{content}},settings:{evmVersion:"paris",outputSelection:{"*":{"*":["evm.deployedBytecode.object"]}}}})));
   testCode="0x"+compiled.contracts["Fixture.sol"].Fixture.evm.deployedBytecode.object;
   await rpc("anvil_setBalance",[gasPayer.address,"0x"+parseEther("5").toString(16)]);
 }
 const calls=mod.atomicCalls(t);
 assert.ok(calls.every(c=>c.value===0n&&c.to));
 const data=encodeFunctionData({abi:parseAbi(["function batch(address[],bytes[])"]),functionName:"batch",args:[calls.map(c=>c.to),calls.map(c=>c.data)]});
 await rpc("anvil_setCode",[account,testCode]);
 try{
   const hash=await wc.sendTransaction({account:gasPayer,to:account,data,gas:12500000n});
   return await pub.waitForTransactionReceipt({hash});
 }finally{await rpc("anvil_setCode",[account,"0x"])}
}
const trade=async(mode,side,v,symbol="BLOB",extra={})=>{
 const r={account,mode,side,atomic:side==="Mint"||side==="Redeem"||mode==="Create"&&!!extra.held||side==="Sell"&&(mode==="SACK"&&!extra.sackPool||!!extra.viaBasket),amount:v,symbol,ticker:"NOEL",bps:100,weights:six.map(l=>l.w*100),...extra};
 for(let i=0;i<20;i++){
   console.log("review",mode,side,symbol);const t=await review(r);console.log("reviewed",t.action);
   if(t.units)r.units=t.units;
   if(t.batch||t.fees?.length){
     const before=await Promise.all((t.fees??[]).map(f=>balance(f.token,treasury)));
     const receipt=await executeBatch(t);
     assert.equal(receipt.status,"success");
     await mod.verifySettlement(t,receipt);
     for(const [i,f] of (t.fees??[]).entries())assert.equal(await balance(f.token,treasury)-before[i],f.amount);
     console.log("Atomic settlement",t.action,t.fees?.length??0);
     return receipt;
   }
   const chargeToken=side==="Sell"&&!t.approval&&t.call.to?.toLowerCase()===(await import("../src/router.ts")).router.toLowerCase()?(r.market?.address??(mode==="SACK"?sack:six.find(l=>l.s===symbol)?.a)):null;
   const feeBefore=chargeToken?await balance(chargeToken,treasury):await pub.getBalance({address:treasury});
   const before=await pub.getBalance({address:account});
   const gas=await pub.estimateGas({...t.call,account});
   await pub.call({...t.call,account});
   console.log("estimated");const h=await wc.sendTransaction({...t.call,gas:gas*125n/100n});
   const rc=await pub.waitForTransactionReceipt({hash:h});
   assert.equal(rc.status,"success");
   const diff=(await pub.getBalance({address:account}))-before+rc.gasUsed*rc.effectiveGasPrice;
   await mod.verifySettlement(t,rc);
   const delta=(chargeToken?await balance(chargeToken,treasury):await pub.getBalance({address:treasury}))-feeBefore;
   if(t.approval||side==="Collect")assert.equal(delta,0n);
   else if(t.nativeFeeCap!=null)assert.equal(delta,(-diff-delta)/100n);
   else if(t.call.value||chargeToken)assert.equal(delta,v/100n);
   console.log("Fee credit",String(delta));
   console.log(t.action,"gas",String(rc.gasUsed),"net HYPE wei",String(diff));
   if(t.approval)continue;
   if(side==="Sell")assert.ok(diff>0n);
   if(t.call.value)assert.ok(diff<0n&&diff>=-t.call.value);
   if(t.launch){
     const factory=(await import("../src/seed.ts")).factory;
     const log=rc.logs.find(l=>l.address.toLowerCase()===factory);
     assert.ok(log?.topics[1]);const share="0x"+log.topics[1].slice(-40);
     assert.equal(await balance(share,account),parseEther("0.999"));
   }
   return rc;
 }
 throw Error("Approval loop");
};
const portion=parseEther("0.006");
try{
 const job=process.argv[2]??"all";
 const run=k=>job==="all"||job===k;
 if(job==="kind"){
   await trade("SACK","Buy",portion);
   const shares=await balance(sack,account);
   await trade("SACK","Sell",shares/5n,"SACK",{atomic:true});
   await trade("SACK","Redeem",shares/2n,"SACK",{atomic:true});
   await trade("SACK","Mint",shares/10n,"SACK",{atomic:true});
   await trade("Create","Buy",portion/5n,"BLOB",{atomic:true,held:true,ticker:"PINE"});
 }
 if(job==="fees"){
   await trade("Token","Buy",portion);
   const blob=six.find(l=>l.s==="BLOB").a;
   await trade("Token","Sell",(await balance(blob,account))/2n);
   await trade("SACK","Buy",portion);
   await trade("Create","Buy",portion);
 }
 if(job==="sack-pool"){
   const extra={sackPool:true};
   await assert.rejects(review({account,mode:"SACK",side:"Buy",symbol:"SACK",amount:parseEther("0.006"),bps:100,weights:[],...extra}),/SACK pool impact/);
   console.log("PASS oversized quote blocked on shallow pool");
   await trade("SACK","Buy",parseEther("0.0001"),"SACK",extra);
   const got=await balance(sack,account);assert.ok(got>0n);
   await trade("SACK","Sell",got/2n,"SACK",extra);
   assert.equal(await balance(sack,account),got-got/2n);
 }
 if(job==="batch"){
   for(const mode of ["SACK","Token"]){
     await trade(mode,"Buy",portion);
     const token=mode==="SACK"?sack:six.find(l=>l.s==="BLOB").a;
     const v=(await balance(token,account))/2n;
     await trade(mode,"Sell",v,"BLOB",{atomic:true});
   }
 }
 if(job==="markets"){
   let errors=0;
   for(const [address,symbol,kind,digits,viaBasket] of [
    ["0x6d1523348ad84210ee51d08676618ff5dd2b2819","UNSEEN","token",18,false],
    ["0xb47c4c8f73f009cc0c0d3f92b388d13e293f0b65","USDC","token",6,false],
    ["0xc76051ec06d24f434d8cca2929c90af32fee3a66","MEGACAP","composite",18,false],
    ["0xc76051ec06d24f434d8cca2929c90af32fee3a66","MEGACAP","composite",18,true],
    ["0x59d2f6d61cefa3862dc1480fb90e02e63787a5c4","MONKIE","composite",18,true]
   ]){
    try{
     const market={address,symbol,kind,digits};
     const start=await balance(address,account);
     await trade("Token","Buy",portion,symbol,{market,viaBasket});
     const amount=(await balance(address,account))-start;assert.ok(amount>0n);
     await trade("Token","Sell",amount/2n,symbol,{market,viaBasket});
     assert.equal(await balance(address,account),start+amount-amount/2n);
     console.log("PASS",symbol,viaBasket?"basket":"pool");
    }catch(e){console.log("CHECK",symbol,viaBasket,e.shortMessage??e.message.slice(0,170),e.details?.slice(0,120));errors++}
   }
   assert.equal(errors,0);
 }
 if(run("tokens")){
   await trade("Split","Buy",portion*6n);
   for(const l of six){
     const before=await balance(l.a,account);assert.ok(before>0n);
     await trade("Token","Buy",portion,l.s);
     const now=await balance(l.a,account);assert.ok(now>before);
     await trade("Token","Sell",now/3n,l.s);
     assert.equal(await balance(l.a,account),now-now/3n);
   }
 }
 if(run("sack")){
   await trade("SACK","Buy",portion);
   const shares=await balance(sack,account);assert.ok(shares>0n);
   await trade("SACK","Sell",shares/3n);
   await trade("SACK","Redeem",shares/3n);
   assert.equal(await balance(sack,account),shares-2n*(shares/3n));
 }
 if(run("seed")){
   await trade("Create","Buy",portion);
   const picks=await Promise.all(["0x5ebd8efb0ff0387702365ec0baccda20621f54eb",six.find(l=>l.s==="BLOB").a].map(async id=>(await searchCatalog(id)).find(t=>t.address===id)));
   await trade("Create","Buy",portion,"BLOB",{picks,weights:[4500,5500],ticker:"STAR",held:false});
   await trade("Prepare","Buy",0n);
   await trade("Create","Buy",portion/2n,"BLOB",{ticker:"NOVA",held:true});
 }
 if(run("manual")){
   await trade("Prepare","Buy",0n);
   const picks=await Promise.all(["BLOB","LEASH"].map(async symbol=>{
      const id=six.find(l=>l.s===symbol).a;
      return (await searchCatalog(id)).find(t=>t.address===id);
   }));
   const manual=await Promise.all(picks.map(async t=>(await balance(t.address,account))/10n));
   await trade("Create","Buy",1n,"BLOB",{picks,weights:[5000,5000],manual,held:true,ticker:"PINE"});
 }
 if(run("mint")){
   await trade("SACK","Buy",portion);
   await trade("SACK","Redeem",(await balance(sack,account))*9n/10n);
   await trade("SACK","Mint",parseEther("0.001"));
   await trade("SACK","Collect",0n);
 }
 console.log("PASS",job);
}catch(e){console.log("FAILED",e.shortMessage??e.message?.slice(0,285),e.details?.slice(0,370),e.cause?.data?.errorName??e.cause?.data?.slice?.(0,85));process.exitCode=1}
finally{await rpc("evm_revert",[start])}
