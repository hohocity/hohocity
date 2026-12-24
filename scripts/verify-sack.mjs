// Read-only launch check. Does not access a wallet, sign, publish or write config.
import {createPublicClient,http,isAddress,parseAbi,formatEther} from "viem";
import {verifyVenue,pools} from "../src/router.ts";
import basket from "../src/basket.json" with {type:"json"};
import settings from "../server/config.json" with {type:"json"};
import assert from "node:assert/strict";
const candidate=process.argv[2]||settings.sack;
if(!candidate){
  console.log("SACK not configured. Run node scripts/verify-sack.mjs 0x… with the official launch address.");
  process.exit(0);
}
assert.ok(isAddress(candidate),"Invalid SACK address");
const address=candidate.toLowerCase();
const client=createPublicClient({transport:http("https://rpc.montramarkets.xyz")});
await verifyVenue(client,true);
await verifyVenue(client);
const abi=parseAbi(["function symbol() view returns(string)","function assets() view returns(address[])","function claimMask() view returns(uint256)","function decimals() view returns(uint8)","function previewMint(uint256) view returns(uint256[])","function previewRedeem(uint256) view returns(uint256[])"]);
const read=(functionName,...args)=>client.readContract({address,abi,functionName,args});
const [symbol,assets,mask,decimals]=await Promise.all(["symbol","assets","claimMask","decimals"].map(x=>read(x)));
assert.equal(symbol,"SACK");
assert.equal(decimals,18);
assert.deepEqual(assets.map(a=>a.toLowerCase()).sort(),basket.map(l=>l.a).sort());
const expected=assets.reduce((bits,a,i)=>basket.find(l=>l.a===a.toLowerCase()).claim?bits|1n<<BigInt(i):bits,0n);
assert.equal(mask,expected,"Unexpected reward mask");
const [mint,redeem,detail]=await Promise.all([read("previewMint",10n**18n),read("previewRedeem",10n**18n),fetch("https://api.montramarkets.xyz/api/composites/"+address,{signal:AbortSignal.timeout(14000)}).then(r=>r.json())]);
assert.equal(detail.address?.toLowerCase(),address);
assert.equal(detail.factory?.toLowerCase(),"0x8263e6da770ee872c48a57e934fc633f519205ab","Unexpected composite factory");
console.table(assets.map((a,i)=>({asset:basket.find(l=>l.a===a.toLowerCase()).s,hops:pools(a).length,mint:formatEther(mint[i]),redeem:formatEther(redeem[i])})));
assert.ok(await client.readContract({address:detail.factory,abi:parseAbi(["function isComposite(address) view returns(bool)"]),functionName:"isComposite",args:[address]}));
assert.deepEqual(detail.recipe.map(l=>l.birthPerShare),basket.map(l=>l.units));
console.log("Verified SACK",address,"Pool",detail.pool?.poolId??"none","Trusted price",detail.value?.trusted,
 "Missing",detail.recipe.filter(l=>detail.value?.unpriced?.includes(l.address)).map(l=>l.symbol));