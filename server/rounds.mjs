// The vault's worker. Cron runs it every two minutes under flock. It signs nothing unless the owner has switched the
// vault on, the bytecode matches the reviewed build, the launch is verified and every step simulates first.
//   keep the gas purse filled from the fees > collect creator fees > turn other fee assets into HYPE >
//   one round an hour: burn half, mint baskets for holders > pay
import {readFileSync,writeFileSync,renameSync,existsSync} from "node:fs";
import {homedir} from "node:os";
import {pathToFileURL} from "node:url";
import {createWalletClient,createPublicClient,http,formatEther,defineChain,keccak256,parseAbiItem,zeroAddress,erc20Abi,parseAbi,decodeEventLog} from "viem";
import {privateKeyToAccount} from "viem/accounts";
import {quoteLeg,route,pools,zap} from "../src/router.ts";
import {searchCatalog,pathFor,wrap} from "../src/catalog.ts";
import {factory,vaultAbi,assets as basketAssets,costs,total,checkFactory} from "../src/seed.ts";
import {detect as detectLaunch} from "./watch-sack.mjs";
import recipe from "../src/basket.json" with {type:"json"};

const json=f=>JSON.parse(readFileSync(f,"utf8"));
const write=(f,o)=>{writeFileSync(f+".next",JSON.stringify(o));renameSync(f+".next",f)};
/** gas per round, per holder listed, per holder paid, and a cushion. Measured on a fork, then rounded up. */
const GAS={round:4000000n,list:7000n,pay:60000n,spare:1500000n};
const check=(ok,why)=>{if(!ok)throw Error(why)};
const eq=(a,b)=>String(a).toLowerCase()===String(b).toLowerCase();
const transfer=parseAbiItem("event Transfer(address indexed from,address indexed to,uint256 value)");
const compositeAbi=parseAbi(["function assets() view returns(address[])","function redeem(uint256,address,uint256,uint256[]) returns(uint256[])","function previewMint(uint256) view returns(uint256[])"]);
const zapAbi=parseAbi(["struct PoolKey { address currency0; address currency1; uint24 fee; int24 tickSpacing; address hooks; }","struct Buy { address composite; uint256 shares; PoolKey[][] routes; uint256[] maxSpend; address to; uint256 deadline; }","function zapIn(Buy b) payable returns (uint256[] spent)"]);
const rewardLeg=basketAssets.map(a=>!!recipe.find(l=>l.a===a.toLowerCase())?.reward);
const up=(n,bps)=>(n*BigInt(10000+bps)+9999n)/10000n;

/** How many baskets half a round mints at the value of the tokens inside, with a cap on every leg.
 *  Minting first collects the basket's own pending rewards, which changes what a share costs, so every size is
 *  measured by simulating the mint itself. `account` must hold `half`. */
export async function basketOrder(pub,basket,half,block,account,bps=50){
 const probe=10n**15n,need=await pub.readContract({address:basket,abi:compositeAbi,functionName:"previewMint",args:[probe],blockNumber:block});
 check(need.length===basketAssets.length&&need.every(x=>x>0n),"Missing mint requirements");
 const listed=total(await costs(pub,need,block)),routes=basketAssets.map(a=>pools(a));check(listed>0n,"No basket price");
 const spend=async shares=>(await pub.simulateContract({account,address:zap,abi:zapAbi,functionName:"zapIn",value:half,args:[{composite:basket,shares,routes,maxSpend:basketAssets.map(()=>half),to:account,deadline:2n**40n}]})).result;
 // Reward legs are tiny and keep growing between blocks. Give them room so a round is not lost over dust.
 const cap=(x,i)=>rewardLeg[i]?up(x,5000):up(x,bps);
 let shares=half*probe/listed*90n/100n;
 for(let i=0;i<7;i++){
  check(shares>0n,"Round too small for the basket");
  const spent=await spend(shares),maxSpend=spent.map(cap),value=total(maxSpend);
  if(value<=half&&(value*1000n>=half*985n||i===6)){
   const small=shares/50n||1n,unit=total(await spend(small));
   return {shares,maxSpend,routes,impact:100*(Number(total(spent)*small)/Number(unit*shares)-1)};
  }
  shares=shares*half/value*(value>half?990n:996n)/1000n;
 }
 throw Error("Basket size did not settle")
}

export async function work({rpc="https://rpc.montramarkets.xyz",dir=homedir()+"/.config/hoho-rounds/",root="/var/www/northpole/",execute=false,
 detect=detectLaunch,listing=async a=>(await searchCatalog(a)).find(t=>t.address===a),valueOf=async a=>(await fetch("https://api.montramarkets.xyz/api/composites/"+a,{signal:AbortSignal.timeout(12000)})).json(),
 confirmations=2,depth=6,wait=true,say=console.log}={}){
const settings=dir+"vault.json";
if(!existsSync(settings))return say("Inactive · no approved vault");
const config=json(settings),vault=config.vault.toLowerCase();
const {abi}=json(new URL("../production/SackRounds.json",import.meta.url));
const chain=defineChain({id:99901,name:"Elysium",nativeCurrency:{name:"HYPE",symbol:"HYPE",decimals:18},rpcUrls:{default:{http:[rpc]}}});
const pub=createPublicClient({chain,transport:http(rpc,{timeout:60000}),pollingInterval:wait?4000:100});
const read=functionName=>pub.readContract({address:vault,abi,functionName});
const official=json(root+"official-sack.json");
if(official.status!=="verified"||!official.token)return say("Waiting for launch");
await checkFactory(pub);
const runtime=await pub.getCode({address:vault});if(!runtime)return say("Waiting for vault");
check(keccak256(runtime)===config.runtimeHash,"Vault code mismatch");
const [owner,token,basket,operator,manager,lane,pool,paused,cap,last,round,tokenFloor,basketFloor,tank,dailyFuel,fuelDay,fuelUsed]=await Promise.all(["owner","token","basket","operator","manager","lane","pool","paused","cap","last","round","tokenFloor","basketFloor","tank","dailyFuel","fuelDay","fuelUsed"].map(read));
if(token===zeroAddress)return say("Waiting for owner binding");
check(Date.now()-official.asOf<240000,"Launch not verified");
const v=await detect(official.token);
check(eq(v.address,token)&&eq(token,official.token.address)&&eq(owner,config.owner)&&eq(v.poolId,pool)&&eq(v.hook,lane)&&eq(v.recipient,vault)&&!v.barred&&v.quote==="HYPE","Unexpected asset, fee recipient or route");
check(eq(manager,await pub.readContract({address:lane,abi:parseAbi(["function poolManager() view returns(address)"]),functionName:"poolManager"})),"Manager mismatch");

// Holder balances, rebuilt from every transfer. The contract checks them again against the total supply.
const head=await pub.getBlock(),end=Number(head.number)-depth;
const file=dir+"state-"+vault+".json";
const st=existsSync(file)?json(file):{next:Math.min(v.launchBlock,config.deployedBlock),balances:{},assets:{},rows:[],totals:{}};
check(Number.isSafeInteger(st.next)&&st.next>0,"Deployment block required");
if(st.hash)check((await pub.getBlock({blockNumber:BigInt(st.next-1)})).hash===st.hash,"Reorg, rebuild state");
function move(a,amt){
 const k=a.toLowerCase();if(k===zeroAddress)return;
 const x=BigInt(st.balances[k]??0)+amt;check(x>=0n,"Incomplete transfer history");
 if(x)st.balances[k]=String(x);else delete st.balances[k]
}
const kind={Converted:"Conversion",Unpacked:"Redemption",Claimed:"Claim",Bought:"Buyback",Burned:"Burn",Paid:"Distribution",Fueled:"Gas"};
for(let i=0;i<100&&st.next<=end;i++){
 const fromBlock=BigInt(st.next),toBlock=BigInt(Math.min(st.next+499,end));
 const [transfers,events,block,fees]=await Promise.all([
  pub.getLogs({address:token,event:transfer,fromBlock,toBlock,strict:true}),
  pub.getLogs({address:vault,fromBlock,toBlock}),pub.getBlock({blockNumber:toBlock}),
  pub.getLogs({event:transfer,args:{to:vault},fromBlock,toBlock,strict:true})]);
 st.assets??={};
 for(const l of fees)if(l.args.value>0n)st.assets[l.address.toLowerCase()]=Number(l.blockNumber);
 for(const {args:t} of transfers){move(t.from,-t.value);move(t.to,t.value)}
 for(const log of events){
  const {eventName:name,args:a}=decodeEventLog({abi,...log}),type=kind[name];if(!type)continue;
  const at=1000*Number((await pub.getBlock({blockNumber:log.blockNumber})).timestamp),n=formatEther;
  const amount=name==="Converted"?a.currency+" → "+n(a.hype)+" HYPE":name==="Unpacked"?n(a.shares)+" shares · "+a.composite:name==="Claimed"||name==="Fueled"?n(a.hype)+" HYPE":
   name==="Burned"?n(a.tokens)+" $SACK burned":name==="Paid"?n(a.shares)+" baskets":n(a.hype)+" HYPE spent";
  st.rows.unshift({type,tx:log.transactionHash,at,round:String(a.round??"—"),amount,holders:Number(a.holders??0)})
 }
 st.hash=block.hash;st.next=Number(toBlock)+1;if(i%10===0)write(file,st)
}
write(file,st);
const [pending,burned,shares,spent,fuel,owed,held,purse]=await Promise.all([read("pending"),read("totalBurned"),read("totalShares"),read("totalSpent"),read("totalFuel"),read("owedTotal"),pub.getBalance({address:vault}),pub.getBalance({address:config.operator})]);
write(root+"sack-ledger.json",{vault,token:v.address,paused,round:String(round),pending:Number(pending),block:st.next-1,last:Number(last),
 totals:{burned:formatEther(burned),shares:formatEther(shares),spent:formatEther(spent),waiting:formatEther(held),gas:formatEther(fuel),owed:formatEther(owed),purse:formatEther(purse)},rows:st.rows.slice(0,2000)});
if(st.next<=end)return say("Catching up",st.next,"of",end);
if(paused||!config.enabled||!execute)return say("Paused");
check(config.enabled===true&&cap>0n&&cap<=BigInt(config.maxRoundWei),"Round limit");
const account=privateKeyToAccount(readFileSync(dir+"gas.key","utf8").trim());
check(eq(account.address,config.operator)&&eq(account.address,operator)&&!eq(owner,operator),"Operator separation");
const wallet=createWalletClient({account,chain,transport:http(rpc,{timeout:60000})});
async function send(functionName,args){
 const tx={address:vault,abi,functionName,args,account};
 const gas=(await pub.estimateContractGas(tx))*12n/10n,gasPrice=await pub.getGasPrice();
 check(gas*gasPrice<=BigInt(config.maxGasWei)&&await pub.getBalance({address:account.address})>=gas*gasPrice,"Operator needs gas");
 if(functionName==="run"){
  // Never start a round the purse cannot finish.
  const n=BigInt((args[3].length-2)/40);
  check(await pub.getBalance({address:account.address})>gasPrice*(gas+n*GAS.pay+GAS.spare),"Purse too low to finish a round");
 }
 const {request}=await pub.simulateContract({...tx,gas,gasPrice});
 const hash=await wallet.writeContract(request);
 say(functionName,hash);
 const r=await pub.waitForTransactionReceipt({hash,confirmations,timeout:90000});check(r.status==="success","Reverted "+functionName);return r
}

// The purse. One round costs this much with every holder paid, priced on the safe side. Hold two and a half rounds,
// and refill from the vault at half of that, before anything else, so the bot never runs dry in the middle.
const people=Object.keys(st.balances).length,price=await pub.getGasPrice();
const oneRound=price*(GAS.round+BigInt(people)*(GAS.list+GAS.pay)+GAS.spare);
const goal=[oneRound*5n/2n,BigInt(config.minPurseWei)].reduce((a,b)=>a>b?a:b),target=goal<tank?goal:tank;
async function refuel(){
 const have=await pub.getBalance({address:account.address});
 if(have>=target/2n&&have>=oneRound)return have;
 const today=(await pub.getBlock()).timestamp/86400n,left=dailyFuel-(today===fuelDay?fuelUsed:0n),vaultHas=await pub.getBalance({address:vault});
 let amount=target-have;for(const limit of [left,vaultHas])if(limit<amount)amount=limit;
 if(amount>price*200000n){
  try{await send("refuel",[amount])}catch(e){say("Refill deferred",e.shortMessage??e.message)}
 }
 return pub.getBalance({address:account.address})
}
await refuel();

// A round that has started is always finished first.
if(pending){
 const block=await read("snapshotBlock");
 if(block>BigInt(end))return say("Round "+round+" settling");
 const logs=await pub.getContractEvents({address:vault,abi,eventName:"Snapshot",fromBlock:block,toBlock:block,args:{round},strict:true});
 check(logs.length>=Number(pending),"Incomplete snapshot logs");
 let sent=0;
 for(const log of logs){
  const {index,holders,balances}=log.args;
  if(log.args.round!==round)continue;
  const committed=await pub.readContract({address:vault,abi,functionName:"batchHash",args:[index]});
  if(BigInt(committed)===0n)continue;
  await send("pay",[round,index,holders,balances]);
  if(++sent===24)break;
 }
 return say("Paid",sent,"batches")
}
const cooldown=dir+"fees-"+vault+".json",retry=existsSync(cooldown)?json(cooldown):{};
const minFee=BigInt(config.minClaimWei);
// Claims and conversions cost gas too. Do them once, right before a round is due, or early if the purse needs it.
const early=(await pub.getBlock()).timestamp<last+3600n;
if(early&&await pub.getBalance({address:account.address})>=oneRound)return say("Next round in",Math.ceil(Number(last+3600n-(await pub.getBlock()).timestamp)/60),"min · purse",formatEther(await pub.getBalance({address:account.address})));
if(BigInt(v.claimable??0)>=minFee){
 try{await send("collect",[])}catch(e){say("Claim deferred",e.shortMessage??e.message)}
}
const own=[{currency0:zeroAddress,currency1:token.toLowerCase(),hooks:lane,fee:8388608,tickSpacing:200}];
const queue=Object.keys(st.assets??{}).filter(a=>(retry[a]??0)<=Date.now()).sort((a,b)=>(retry[a]??0)-(retry[b]??0));
for(const currency of queue.slice(0,8)){
 retry[currency]=Date.now()+3600000;
 try{
  let amount=await pub.readContract({address:currency,abi:erc20Abi,functionName:"balanceOf",args:[vault]});
  if(eq(currency,basket))amount-=await read("owedTotal"); // set aside for holders
  if(!amount)continue;
  if(currency===wrap){if(amount>=minFee)await send("unwrap",[amount]);continue}
  if(!eq(currency,token)&&await pub.readContract({address:factory,abi:vaultAbi,functionName:"isComposite",args:[currency]})){
   const inside=await pub.readContract({address:currency,abi:compositeAbi,functionName:"assets"});
   check(inside.length>=2&&inside.length<=16,"Asset count");
   const {result}=await pub.simulateContract({address:currency,abi:compositeAbi,functionName:"redeem",account:vault,args:[amount,vault,0n,inside.map(()=>0n)]});
   check(result.some(n=>n>0n),"Dust");
   const floors=result.map(n=>n-n/200n);
   const gas=await pub.estimateContractGas({address:vault,abi,functionName:"unpack",args:[currency,amount,floors],account});
   const info=await valueOf(currency),worth=Number(formatEther(amount))*Number(info.value?.hype);
   check(eq(info.address,currency)&&info.value?.trusted&&worth>=Number(formatEther(gas*(await pub.getGasPrice())*3n+minFee)),"Not worth the gas yet");
   await send("unpack",[currency,amount,floors]);
   for(const t of inside){st.assets[t.toLowerCase()]=end;retry[t.toLowerCase()]=0}
   write(file,st);continue
  }
  // Only validated Montra routes. Calldata from a listing is never accepted.
  let venue=own;
  if(!eq(currency,token)){
   const entry=await listing(currency);
   check(entry&&!entry.blocked,"No tradeable listing");
   pathFor(entry);venue=entry.route.hops;
  }
  const path=route(currency,true,venue).map(h=>({currency:h.intermediateCurrency,fee:h.fee,spacing:h.tickSpacing,hook:h.hooks,data:h.hookData}));
  const at=await pub.getBlock();
  let size=amount;
  for(let n=0;n<8;n++,size/=2n){
   if(size<1000n||size>=2n**128n)continue;
   const q=await quoteLeg(pub,currency,true,size,50,at.number,venue);
   if(q.impact==null||Math.abs(q.impact)>=1)continue;
   const args=[currency,size,q.min,at.timestamp+110n,path];
   const gas=await pub.estimateContractGas({address:vault,abi,functionName:"convert",args,account});
   if(q.min>minFee/2n+gas*(await pub.getGasPrice())*3n)await send("convert",args);
   break
  }
 }catch(e){say("Conversion deferred",currency,e.shortMessage??e.message)}
}
write(cooldown,retry);

const have=await refuel(),current=await pub.getBlock();
if(current.timestamp<last+3600n)return say("Next round in",Math.ceil(Number(last+3600n-current.timestamp)/60),"min");
let amount=await pub.getBalance({address:vault});if(amount>cap)amount=cap;amount-=amount%2n;
// An hourly round must be worth its own network fees. A quiet hour waits and joins the next one.
const cost=price*(GAS.round+BigInt(people)*(GAS.list+GAS.pay/2n)),least=[BigInt(config.minRoundWei),cost*10n].reduce((a,b)=>a>b?a:b);
if(amount<least)return say("Saving up",formatEther(amount),"of",formatEther(least),"HYPE");
if(have<oneRound)return say("Purse",formatEther(have),"of",formatEther(oneRound),"HYPE. Waiting for a refill");
check(await pub.readContract({address:token,abi:erc20Abi,functionName:"totalSupply",blockNumber:BigInt(end)})===Object.values(st.balances).reduce((a,b)=>a+BigInt(b),0n),"Index incomplete");
if(current.number>BigInt(end)){
 const recent=await pub.getLogs({address:token,event:transfer,fromBlock:BigInt(end+1),toBlock:current.number,strict:true});
 for(const {args:t} of recent){move(t.from,-t.value);move(t.to,t.value)}
}
const list=Object.keys(st.balances).filter(a=>![vault,manager.toLowerCase(),"0x"+"0".repeat(36)+"dead"].includes(a)).sort();
check(list.length>0,"No eligible holders");
// Spend everything collected, or as much as the markets take without moving more than 1%.
let burn,bags;
for(let n=0;;n++){
 burn=await quoteLeg(pub,token,false,amount/2n,50,current.number,own);
 bags=await basketOrder(pub,basket,amount/2n,current.number,vault);
 if(burn.impact!=null&&Math.abs(burn.impact)<1&&bags.impact<1)break;
 amount=amount/2n;amount-=amount%2n;
 check(n<8&&amount>=BigInt(config.minRoundWei),"Price impact above 1%");
}
const half=amount/2n,rate=n=>n*10n**18n/half;
check(rate(burn.min)>=tokenFloor&&rate(bags.shares)>=basketFloor,"Price passed the owner's limit. Renew it on the setup page.");
await send("run",[round+1n,current.timestamp+110n,{hype:amount,minToken:burn.min,shares:bags.shares,routes:bags.routes,maxSpend:bags.maxSpend},"0x"+list.map(a=>a.slice(2)).join("")]);
return say("Round",String(round+1n),formatEther(amount),"HYPE",list.length,"holders")
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)
 work({execute:process.argv[2]==="--execute"}).then(()=>process.exit(0),e=>{console.error(e.shortMessage??e.message);process.exit(1)});
