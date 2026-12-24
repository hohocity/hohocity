// Read-only Elysium quotes. Exercise the constructor with a public SACK creator as the
// eth_call account, without wallet keys, approvals, signing or broadcasting.
import {createPublicClient,http,parseEther,decodeAbiParameters,zeroAddress} from 'viem';
import assert from 'node:assert/strict';
import {searchCatalog,pathFor,customSeed,extraAssets} from '../src/catalog.ts';
import {checkFactory} from '../src/seed.ts';
const c=createPublicClient({transport:http("https://rpc.montramarkets.xyz")});
const user="0x62d69839565726f9bdb1c3822bf95e3a0765da26";
await checkFactory(c);
const legs=await Promise.all(["0x5ebd8efb0ff0387702365ec0baccda20621f54eb","0x547a2a9c5af6e4372ead794e80eaf3f42dbbaaac"].map(async id=>(await searchCatalog(id)).find(l=>l.address===id)));
assert.deepEqual(legs.map(a=>pathFor(a).length),[1,2]);
const bad=structuredClone(legs[0]);bad.route.hops[0].fee=123;assert.throws(()=>pathFor(bad));
assert.equal(extraAssets(legs).length,2);
const block=await c.getBlockNumber();
const args=[parseEther("0.006"),100,block,BigInt(Math.floor(Date.now()/1000)+180)];
await assert.rejects(customSeed(c,[legs[0],legs[0]],[5000,5000],"TEST",...args));
await assert.rejects(customSeed(c,legs,[4500,5600],"TEST",...args));
const seed=await customSeed(c,legs,[4500,5500],"TEST",...args);
assert.equal(seed.assets.length,4);
assert.ok(seed.call.value<=args[0]);
console.log("Quote checked for YTR, BLOB + WHYPE and KNTQ",seed.call.value);
try{
 console.log("Gas estimate",await c.estimateGas({...seed.call,account:user}));
 const sim=await c.call({...seed.call,account:user});
 console.log("Successful eth_call for custom creation",sim.data??"empty constructor return");
}catch(e){console.error("Simulation failed",e.shortMessage,e.details?.slice(0,270));process.exitCode=1}
