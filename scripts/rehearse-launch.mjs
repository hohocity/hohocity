// The whole plan on a private loopback fork of Elysium: deploy, launch, trade, link, switch on, collect, burn, mint,
// pay. It uses the launch wallet's real address and balance, the exact deployment bytes and the server's own worker.
// Nothing leaves this machine. The fork impersonates accounts, so no key is needed or used.
//   node scripts/rehearse-launch.mjs
import {spawn} from "node:child_process";
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import assert from "node:assert/strict";
import {createPublicClient,createWalletClient,http,parseEther,formatEther,zeroAddress,erc20Abi,parseAbi,toHex,keccak256,encodeAbiParameters,parseAbiParameters,encodeFunctionData,stringToHex,parseAbiItem} from "viem";
import {generatePrivateKey,privateKeyToAccount} from "viem/accounts";
import {quoteLeg,order,pools,zap,permit,router} from "../src/router.ts";
import {selectTreasury,cityFee,plannedVault,approvedRuntime} from "../src/cityFee.ts";
import {assets as legs,sack} from "../src/seed.ts";
import {ZAP_ABI} from "../src/wallet.ts";
import {work,basketOrder} from "../server/rounds.mjs";
import buyInit from "../src/buy-init.json" with {type:"json"};
import unsigned from "../production/SackRounds-unsigned.json" with {type:"json"};
import template from "../production/launch-template.json" with {type:"json"};
import baseConfig from "../production/rounds-config.json" with {type:"json"};
const {abi}=JSON.parse(readFileSync("production/SackRounds.json","utf8"));
const port=Number(process.env.PORT??18655),host="http://127.0.0.1:"+port,ok=(...a)=>console.log("PASS",...a);
const anvil=spawn("production/studio/node_modules/@foundry-rs/anvil-win32-amd64/bin/anvil.exe",["--host","127.0.0.1","--port",String(port),"--chain-id","99901","--accounts","0","--hardfork","cancun","--auto-impersonate","--gas-price","1000000000","--fork-url","https://rpc.montramarkets.xyz","--silent"],{stdio:["ignore","ignore","inherit"],windowsHide:true});
try{
 const p=createPublicClient({transport:http(host,{timeout:90000}),pollingInterval:60}),rpc=(method,params=[])=>p.request({method,params});
 for(let i=0;i<60&&anvil.exitCode===null;i++){try{await fetch(host);break}catch{await new Promise(r=>setTimeout(r,500))}}
 assert.equal(anvil.exitCode,null);assert.match(await rpc("web3_clientVersion"),/anvil/i);
 const owner=unsigned.account,vault=unsigned.expected,lane="0x6b1216a40b65c83e9c9e18a562c446697b8cf8ec",manager=unsigned.poolManager;
 const receipt=async(hash,want="success")=>{const r=await p.waitForTransactionReceipt({hash});assert.equal(r.status,want);return r};
 const as=async(from,to,data="0x",value=0n,want="success")=>{
  if(want==="success")await p.call({account:from,to:to??undefined,data,value}).catch(e=>{let c=e;while(c&&!c.data&&c.cause)c=c.cause;throw Error("Refused "+(c?.data?.data??c?.data??e.shortMessage)+" "+(e.details??""))});
  return receipt(await rpc("eth_sendTransaction",[{from,...(to?{to}:{}),data,value:toHex(value),gas:toHex(data.length>12000||!to?12000000n:8000000n)}]),want)};
 const wcall=(from,functionName,args,want)=>as(from,vault,encodeFunctionData({abi,functionName,args}),0n,want);
 const bal=(token,who)=>p.readContract({address:token,abi:erc20Abi,functionName:"balanceOf",args:[who]});
 const supply=token=>p.readContract({address:token,abi:erc20Abi,functionName:"totalSupply"}),look=functionName=>p.readContract({address:vault,abi,functionName});

 // 1. Deployment. The wallet has already sent something else first, which must not matter.
 const key=generatePrivateKey(),operator=privateKeyToAccount(key).address;
 await as(owner,operator,"0x",parseEther(".1"));
 const before=await p.getBalance({address:owner});
 // The real vault is live since 22 December 2026. A fresh fork already holds it.
 const live=await p.getCode({address:vault}),made=live&&live!=="0x"?null:await as(owner,unsigned.to,unsigned.data);
 assert.equal(vault,plannedVault);
 const code=await p.getCode({address:vault});assert.equal(keccak256(code),approvedRuntime);assert.equal(approvedRuntime,unsigned.runtimeHash);
 assert.equal((await look("owner")).toLowerCase(),owner);assert.equal(await look("paused"),true);
 ok(made?"vault deployed at the planned address, cost":"the real deployed vault is in place, cost",formatEther(before-await p.getBalance({address:owner})),"HYPE");
 assert.equal(selectTreasury(code),vault);

 // 2. Launch through Montra's own contract, creator fees to the vault.
 const word=a=>a.toLowerCase().slice(2).padStart(64,"0"),text=s=>stringToHex(s,{size:32}).slice(2);
 const words=template.input.slice(10).match(/.{64}/g);
 // Slot 4 is Montra's fee step (0 = 1%), 9 and 10 point at the name and symbol, 15 is the salt.
 const put=(slot,s)=>{const at=9+parseInt(words[slot],16)/32;words[at]=s.length.toString(16).padStart(64,"0");words[at+1]=text(s)};
 put(9,"Santas Sack");put(10,"SACK");words[4]="0".repeat(64);words[15]=keccak256(stringToHex("rehearsal"+Date.now())).slice(2);
 assert.equal(words[template.recipientSlot],word(template.recipient));words[template.recipientSlot]=word(vault);
 // No first buy, so the launch costs network fees only and must fit the wallet's real balance.
 const l0=await p.getBalance({address:owner}),launch=await as(owner,template.to,template.input.slice(0,10)+words.join(""));
 const mint=launch.logs.find(l=>l.topics[0]===keccak256(stringToHex("Transfer(address,address,uint256)"))&&BigInt(l.topics[1])===0n);
 const token=mint.address.toLowerCase();
 assert.equal(await p.readContract({address:token,abi:erc20Abi,functionName:"symbol"}),"SACK");
 const pool=keccak256(encodeAbiParameters(parseAbiParameters("address,address,uint24,int24,address"),[zeroAddress,token,8388608,200,lane]));
 assert.ok(launch.logs.some(l=>l.topics.includes(pool)));
 ok("SACK launched through Montra",token,"supply",formatEther(await supply(token)),"cost",formatEther(l0-await p.getBalance({address:owner})),"HYPE");

 // 3. Real trades. Every buy and sale is built by the game's own order code with its 1% cut.
 const path=[{currency0:zeroAddress,currency1:token,hooks:lane,fee:8388608,tickSpacing:200}];
 const traders=Array.from({length:40},()=>privateKeyToAccount(generatePrivateKey()).address);
 for(const t of traders)await rpc("anvil_setBalance",[t,toHex(parseEther("50"))]);
 const now=async()=>(await p.getBlock()).timestamp;
 async function buy(who,hype){
  // A price that moved past the limit is refused. Quote again, as the exchange does.
  for(let n=0;;n++){
   const fee=cityFee(hype),fill=await quoteLeg(p,token,false,hype-fee,500,await p.getBlockNumber(),path);
   const t=order([fill],false,(await now())+600n,path,fee);
   try{await as(who,t.to,t.data,t.value);return}catch(e){if(n===4||!/0x8b063d73/.test(e.message))throw e;await rpc("evm_increaseTime",[30]);await rpc("evm_mine")}
  }
 }
 const start=await p.getBalance({address:vault});
 for(const [i,t] of traders.entries())await buy(t,parseEther(String(.4+i*.05)));
 const cut=await p.getBalance({address:vault})-start;
 assert.ok(cut>parseEther(".5"));ok("40 buys in the game's exchange paid the vault",formatEther(cut),"HYPE");
 // A sale pays its cut in $SACK. A basket purchase pays through the single-use contract, which checks the vault's code.
 const seller=traders[39],part=(await bal(token,seller))/3n;
 await as(seller,token,encodeFunctionData({abi:erc20Abi,functionName:"approve",args:[permit,part]}));
 await as(seller,permit,encodeFunctionData({abi:parseAbi(["function approve(address,address,uint160,uint48)"]),functionName:"approve",args:[token,router,part,Number(await now())+900]}));
 const sf=cityFee(part),sale=await quoteLeg(p,token,true,part-sf,300,await p.getBlockNumber(),path),so=order([sale],true,(await now())+600n,path,sf);
 await as(seller,so.to,so.data);assert.equal(await bal(token,vault),sf);
 const bo=await basketOrder(p,sack,parseEther(".3"),await p.getBlockNumber(),traders[1]),limit=bo.maxSpend.reduce((a,b)=>a+b,0n),h0=await p.getBalance({address:vault});
 const zapIn=encodeFunctionData({abi:ZAP_ABI,functionName:"zapIn",args:[{composite:sack,shares:bo.shares,routes:bo.routes,maxSpend:bo.maxSpend,to:traders[1],deadline:(await now())+600n}]});
 await as(traders[1],null,buyInit.init+zapIn.slice(10),limit+limit/100n);
 assert.ok(await p.getBalance({address:vault})>h0);assert.equal(await bal(sack,traders[1]),bo.shares);
 ok("sale cut and basket cut reached the vault too");

 // 4. Owner links the coin and switches rounds on. The bot is a throwaway key that owns the 0.1 HYPE sent above, no more.
 const stranger=traders[5],tiny=privateKeyToAccount(generatePrivateKey()).address;
 await as(traders[7],token,encodeFunctionData({abi:erc20Abi,functionName:"transfer",args:[tiny,parseEther("20000")]}));
 await wcall(stranger,"bind",[token,pool],"reverted");await wcall(owner,"bind",[token,"0x"+"11".repeat(32)],"reverted");
 await wcall(owner,"bind",[token,pool]);await wcall(owner,"bind",[token,pool],"reverted");
 const probe=parseEther(".001"),q=await quoteLeg(p,token,false,probe,50,await p.getBlockNumber(),path),small=await basketOrder(p,sack,parseEther(".01"),await p.getBlockNumber(),traders[2]);
 const one=10n**18n,rules=(o={})=>({limit:parseEther("2"),minToken:floors[0],minShare:floors[1],tank:parseEther("0.5"),dailyFuel:parseEther("1"),minPay:parseEther("0.0005"),...o}),floors=[q.out*one/probe/20n,small.shares*one/parseEther(".01")/20n];
 await wcall(stranger,"configure",[stranger,rules(),false],"reverted");
 await wcall(owner,"configure",[operator,rules(),false]);
 ok("only the owner can link the coin and switch the vault on");

 // 4b. Attacks. A holder tries to jam payouts by sending dust to contracts. A stolen bot key tries everything it can.
 for(const trap of [sack,zap,router,token])await as(traders[3],token,encodeFunctionData({abi:erc20Abi,functionName:"transfer",args:[trap,1000n]}));
 const fakeHop={currency0:zeroAddress,currency1:legs[0],hooks:zeroAddress,fee:10000,tickSpacing:200};
 const bags=await basketOrder(p,sack,parseEther(".05"),await p.getBlockNumber(),vault),good={hype:parseEther(".1"),minToken:(await quoteLeg(p,token,false,parseEther(".05"),50,await p.getBlockNumber(),path)).min,shares:bags.shares,routes:bags.routes,maxSpend:bags.maxSpend};
 const people=[...new Set([...traders,owner,sack,zap,router,token,tiny].map(a=>a.toLowerCase()))].sort(),pack=l=>"0x"+l.map(a=>a.slice(2)).join("");
 const everyone=(await Promise.all(people.map(async a=>await bal(token,a)?a:null))).filter(Boolean);
 const attempt=async(o,list=everyone,from=operator,round=1n)=>wcall(from,"run",[round,(await now())+100n,{...good,...o},pack(list)],"reverted");
 // The untouched order is valid, so each refusal below is down to the one thing changed.
 await p.simulateContract({account:operator,address:vault,abi,functionName:"run",args:[1n,(await now())+100n,good,pack(everyone)]});
 await attempt({},everyone,stranger);await attempt({},everyone.slice(1));await attempt({},[...everyone.slice(0,-1),everyone.at(-2)]);
 await attempt({hype:parseEther("2.1")});await attempt({minToken:good.minToken/40n});await attempt({shares:good.shares/40n});await attempt({maxSpend:good.maxSpend.map(x=>x*2n)});
 await attempt({routes:good.routes.map((r,i)=>i?r:[fakeHop])});await attempt({},everyone,operator,2n);
 await wcall(operator,"recover",[zeroAddress,1n],"reverted");await wcall(operator,"bind",[token,pool],"reverted");await wcall(operator,"configure",[operator,rules(),false],"reverted");
 await wcall(operator,"refuel",[parseEther("0.45")],"reverted");await wcall(stranger,"refuel",[1n],"reverted");await wcall(operator,"settle",[stranger],"reverted");
 await wcall(operator,"convert",[token,1000000n,1n,(await now())+100n,[{currency:zeroAddress,fee:10000,spacing:200,hook:zeroAddress,data:"0x"}]],"reverted");
 ok("16 attacks refused: stranger, missing or doubled holder, over the cap, bad prices, overspend, fake pools, withdrawals, overfilling the purse");

 // 5. The server's worker, pointed at this fork. Montra's indexer cannot see a fork, so its answers come from chain data here.
 const dir=mkdtempSync(join(tmpdir(),"hoho-rehearsal-")).replaceAll("\\","/")+"/";mkdirSync(dir+"www");
 writeFileSync(dir+"vault.json",JSON.stringify({...baseConfig,operator,deployedBlock:Number(made?.blockNumber??launch.blockNumber-1n)}));writeFileSync(dir+"gas.key",key);
 const hookAbi=parseAbi(["function claim(bytes32,address)"]);
 async function claimable(){try{await p.simulateContract({address:lane,abi:hookAbi,functionName:"claim",args:[pool,vault],account:vault});return parseEther("1")}catch(e){log.push("claim simulation "+(e.cause?.raw??e.cause?.signature??e.shortMessage));return 0n}}
 const facts=async()=>({address:token,poolId:pool,hook:lane,recipient:vault,barred:false,quote:"HYPE",launchBlock:Number(launch.blockNumber),claimable:String(await claimable())});
 const log=[];
 const tick=async()=>{writeFileSync(dir+"www/official-sack.json",JSON.stringify({status:"verified",asOf:Date.now(),token:{address:token}}));
  await work({rpc:host,dir,root:dir+"www/",execute:true,detect:facts,confirmations:1,depth:0,wait:false,valueOf:async a=>({address:a,value:{trusted:true,hype:1}}),listing:async()=>undefined,say:(...a)=>log.push(a.join(" "))})};
 const s0=await supply(token),v0=await p.getBalance({address:vault}),holdings=new Map();
 for(const t of [...traders,owner,sack,zap,router,token,tiny])holdings.set(t,await bal(token,t));
 await tick();
 const logs=await p.getContractEvents({address:vault,abi,fromBlock:launch.blockNumber});
 const ev=n=>logs.filter(l=>l.eventName===n).map(l=>l.args);
 assert.equal(ev("Claimed").length,1,log.join("\n"));assert.ok(ev("Claimed")[0].hype>0n);ok("creator fees collected",formatEther(ev("Claimed")[0].hype),"HYPE");
 assert.ok(ev("Converted").length>=1);ok("cut paid in $SACK turned into",formatEther(ev("Converted")[0].hype),"HYPE");
 const bought=ev("Bought")[0],burn=ev("Burned")[0];assert.ok(bought&&burn,log.join("\n"));
 assert.equal(await supply(token),s0-burn.tokens);assert.equal(await bal(token,vault),0n);
 ok("round 1 used",formatEther(bought.hype),"HYPE. Burned",formatEther(burn.tokens),"$SACK. Supply",formatEther(s0),">",formatEther(await supply(token)));
 // Compare both halves at the price paid.
 const gross=v0+ev("Claimed")[0].hype+ev("Converted").reduce((a,c)=>a+c.hype,0n)-ev("Fueled").reduce((a,c)=>a+c.hype,0n),left=await p.getBalance({address:vault});
 const halfSpent=(gross-left);assert.equal(halfSpent,bought.hype);
 assert.equal(await bal(sack,vault),bought.shares);ok("minted",formatEther(bought.shares),"baskets for holders. Left for the next round",formatEther(left),"HYPE");
 const pending=await look("pending");assert.equal(pending,2n);
 await wcall(owner,"recover",[zeroAddress,1n],"reverted");
 await tick();assert.equal(await look("pending"),0n);
 const eligible=[...holdings.values()].reduce((a,b)=>a+b,0n)+0n,paid=[];
 for(const [t,h] of holdings){const got=await bal(sack,t)-(t===traders[1]?bo.shares:0n);if(t===sack&&!got)continue;if(t===tiny)continue;paid.push(got);const want=bought.shares*h/await look("eligible");assert.equal(got,want,t)}
 assert.ok(eligible<=await look("eligible"));assert.ok(bought.shares-paid.reduce((a,b)=>a+b,0n)<bought.shares/1000n);
 ok("all",paid.filter(Boolean).length,"holders paid in exact proportion, in",String(pending),"batches");
 const ledger=JSON.parse(readFileSync(dir+"www/sack-ledger.json","utf8"));

 // 6. Hour after hour with trading in between. Nobody signs anything and nobody sends the bot gas.
 await tick();assert.ok(log.at(-1).startsWith("Next round in"),log.at(-1));ok("a second round within the hour is refused:",log.at(-1));
 const purse=()=>p.getBalance({address:operator}),hour=async()=>{await rpc("evm_increaseTime",[3601]);await rpc("evm_mine")};
 let lowest=await purse(),hours=0;const seen=[];
 for(let h=0;h<9;h++){
  // Hour 5 is quiet, so its round waits. Before hour 7 the purse is nearly emptied.
  if(h!==5)for(let k=0;k<4;k++)await buy(traders[(h*4+k)%40],parseEther(h===3?"14":"4"));
  if(h===7)await rpc("anvil_setBalance",[operator,toHex(parseEther(".003"))]);
  await hour();const was=await look("round");
  for(let k=0;k<3;k++){await tick();if(await look("round")>was&&await look("pending")===0n)break}
  const now=await look("round");assert.equal(await look("pending"),0n,log.slice(-6).join("\n"));
  if(now>was)hours++;if(h!==7){const x=await purse();if(x<lowest)lowest=x}
  seen.push(now>was?"round "+now:"waited");
 }
 const q2=await quoteLeg(p,token,false,probe,50,await p.getBlockNumber(),path);
 assert.ok(hours>=7,seen.join(", ")+"\n"+log.slice(-30).join("\n"));assert.ok(seen.includes("waited"));
 ok("9 hours:",seen.join(", "),"with the coin up",(Number(q.out)/Number(q2.out)).toFixed(1)+"x");
 const fuel=await look("totalFuel");assert.ok(fuel>0n&&await purse()>parseEther(".04"));
 ok("bot started with 0.1 HYPE, refilled itself with",formatEther(fuel),"and never fell below",formatEther(lowest),"on its own. Nearly emptied to 0.003, it recovered to",formatEther(await purse()));
 const got=await bal(sack,tiny),waiting=await p.readContract({address:vault,abi,functionName:"owed",args:[tiny]});
 assert.ok(got+waiting>0n);ok("a tiny holder's share adds up until worth sending. Received",formatEther(got),"waiting",formatEther(waiting));
 if(waiting){await wcall(stranger,"settle",[tiny]);assert.equal(await bal(sack,tiny),got+waiting);ok("and anyone can release it early to that holder")}
 const last=JSON.parse(readFileSync(dir+"www/sack-ledger.json","utf8"));await tick();
 assert.ok(["Burn","Buyback","Distribution","Claim","Gas"].every(t=>last.rows.some(r=>r.type===t)));
 ok("dashboard ledger",JSON.stringify(last.totals),ledger.rows.length,">",last.rows.length,"rows");
 const spentGas=parseEther(".1")+fuel-await purse()-parseEther("0");console.log("Fees in",formatEther(await look("totalSpent")+fuel),"HYPE. Network fees took",(100*Number(fuel)/Number(await look("totalSpent")+fuel)).toFixed(2)+"%");void spentGas;
 // A stolen bot key: the most it can take is the purse and the daily refill.
 await rpc("anvil_setBalance",[vault,toHex(parseEther("30"))]);const used0=await look("fuelUsed");let taken=0n;
 for(let k=0;k<12;k++){await rpc("anvil_setBalance",[operator,toHex(parseEther(".01"))]);try{await p.simulateContract({account:operator,address:vault,abi,functionName:"refuel",args:[parseEther(".2")]});await wcall(operator,"refuel",[parseEther(".2")]);taken+=parseEther(".2")}catch{break}}
 assert.ok(taken+used0<=one);ok("a stolen bot key could take at most",formatEther(one),"HYPE a day for gas, out of 30 in the vault");

 // 7. Pause and withdraw.
 await wcall(owner,"configure",[operator,{limit:0n,minToken:0n,minShare:0n,tank:0n,dailyFuel:0n,minPay:0n},true]);
 const kept=await look("owedTotal"),own=await bal(sack,vault);if(kept)await wcall(owner,"recover",[sack,own-kept+1n],"reverted");
 await wcall(stranger,"recover",[zeroAddress,1n],"reverted");
 const rest=await p.getBalance({address:vault});if(rest)await wcall(owner,"recover",[zeroAddress,rest]);assert.equal(await p.getBalance({address:vault}),0n);
 await tick();assert.equal(log.at(-1),"Paused");ok("owner can pause and withdraw, a stranger cannot");
 if(process.env.VERBOSE)console.log(log.join("\n"));
}finally{anvil.kill()}
