// Isolated, disposable Anvil network. No live keys, network or transactions.
import {spawn} from "node:child_process";
import assert from "node:assert/strict";
import {createPublicClient,createWalletClient,http,parseEther,zeroAddress,keccak256,encodeAbiParameters,parseAbiParameters,encodeFunctionData} from "viem";
import {compile} from "./compile-rounds.mjs";
import {detect,creator} from "../server/watch-sack.mjs";
const fake="0x"+"ab".repeat(20),launchTx="0x"+"10".repeat(32);
const info={symbol:"SACK",creator,address:fake,launchTx};
const fetcher=async path=>path.startsWith("wallets/")?{tokens:[info],total:1}:info;
const call=async (k,a)=>({eth_chainId:99901,eth_getTransactionReceipt:{from:creator,transactionHash:launchTx,logs:[{address:fake}],blockNumber:11,status:"0x1"},eth_blockNumber:20,eth_call:a?.[0]?.data==="0x95d89b41"?("0x"+"20".padStart(64,"0")+"4".padStart(64,"0")+"5341434b".padEnd(64,"0")):18})[k];
assert.equal((await detect(null,fetcher,call)).address,fake);
await assert.rejects(detect(null,async()=>({tokens:[info,info]}),call));
await assert.rejects(detect(null,fetcher,async(k,a)=>k==="eth_chainId"?1:call(k,a)));
assert.equal(await detect(null,async()=>({total:0,tokens:[]}),call),null);
console.log("PASS launch identity, ambiguity, network and waiting");
// Stand-ins for the token, the basket, Montra's router and lane, and the zap. The real ones run in rehearse-launch.mjs.
const c=compile(`
contract Token {
 mapping(address=>uint) public balanceOf;
 mapping(address=>bool) public closed;
 uint public totalSupply;
 function seed(uint start,uint count) external {for(uint i=start;i<start+count;++i)mint(address(uint160(i)),1 ether);}
 function mint(address a,uint n) public {balanceOf[a]+=n;totalSupply+=n;}
 function burn(uint n) external {balanceOf[msg.sender]-=n;totalSupply-=n;}
 function close(address a) external {closed[a]=true;}
 function transfer(address a,uint n) public returns(bool){require(!closed[a],"closed");balanceOf[msg.sender]-=n;balanceOf[a]+=n;return true;}
}
contract Venue {
 function claim(bytes32,address a) external {payable(a).transfer(1 ether);}
 function execute(bytes calldata commands,bytes[] calldata args,uint256) external payable{
  require(keccak256(commands)==keccak256(hex"1004"));
  (,bytes[] memory data)=abi.decode(args[0],(bytes,bytes[]));
  SackRounds.Swap memory s=abi.decode(data[0],(SackRounds.Swap));
  require(s.amount==msg.value);
  Token(s.path[0].currency).mint(msg.sender,msg.value*4);
 }
}
contract MintZap {
 function zapIn(Zap.Buy calldata b) external payable returns(uint256[] memory spent){
  spent=new uint256[](b.maxSpend.length);uint cost=b.shares/2;require(cost<=msg.value);spent[0]=cost;
  Token(b.composite).mint(b.to,b.shares);
  payable(msg.sender).transfer(msg.value-cost);
 }
}`);
const host="http://127.0.0.1:18647",anvil=spawn("production/studio/node_modules/@foundry-rs/anvil-win32-amd64/bin/anvil.exe",["--host","127.0.0.1","--port","18647","--chain-id","99901","--gas-limit","250000000","--silent"],{stdio:"ignore",windowsHide:true});
try{
 const p=createPublicClient({transport:http(host),pollingInterval:50}),rpc=(method,params=[])=>p.request({method,params});
 await new Promise(r=>setTimeout(r,900));
 assert.equal(anvil.exitCode,null);assert.match(await rpc("web3_clientVersion"),/anvil/i);
 const [owner,operator,a,b,shut]=(await rpc("eth_accounts")).map(x=>x.toLowerCase());
 const w=createWalletClient({transport:http(host),account:owner});
 const basket="0x9671f16fdd4032480d3a5aeb3669aa9fa34707ee",router="0xa13f7611115752deb2b13813bdde16a5073e4b45",lane="0x6b1216a40b65c83e9c9e18a562c446697b8cf8ec",zap="0x8d92c4691a737840c7555fc00fbbb84df5190490";
 for(const [x,k] of [[basket,"Token"],[fake,"Token"],[router,"Venue"],[lane,"Venue"],[zap,"MintZap"]])await rpc("anvil_setCode",[x,"0x"+c[k].evm.deployedBytecode.object]);
 await rpc("anvil_setBalance",[lane,"0x"+parseEther("1").toString(16)]);
 const receipt=hash=>p.waitForTransactionReceipt({hash}),abi=c.SackRounds.abi;
 const v=(await receipt(await w.deployContract({abi,bytecode:"0x"+c.SackRounds.evm.bytecode.object,args:[router,owner],chain:null}))).contractAddress;
 async function send(fn,args,from=owner,to=v,expect="success"){
  const hash=await w.sendTransaction({chain:null,account:from,to,gas:fn==="refuel"?1000000n:200000000n,data:encodeFunctionData({abi:to===v?abi:c.Token.abi,functionName:fn,args})});
  const result=await receipt(hash);assert.equal(result.status,expect,fn);return result
 }
 const pool=keccak256(encodeAbiParameters(parseAbiParameters("address,address,uint24,int24,address"),[zeroAddress,fake,8388608,200,lane]));
 const one=parseEther("1"),half=one/2n;
 const rules=(o={})=>({limit:one,minToken:one,minShare:one,tank:one/2n,dailyFuel:one,minPay:0n,...o}),none={limit:0n,minToken:0n,minShare:0n,tank:0n,dailyFuel:0n,minPay:0n};
 await send("configure",[operator,rules(),false],owner,v,"reverted");
 await send("bind",[fake,pool]);
 await send("configure",[owner,rules(),false],owner,v,"reverted");
 await send("configure",[operator,rules(),false]);
 await send("collect",[],a,v,"reverted");await send("collect",[],operator);
 await send("mint",[a,300n],owner,fake);await send("mint",[b,100n],owner,fake);
 const pack=l=>"0x"+l.map(s=>s.slice(2)).join(""),now=async()=>(await p.getBlock()).timestamp;
 const route=[{currency0:zeroAddress,currency1:fake,fee:8388608,tickSpacing:200,hooks:lane}],order={hype:one,minToken:one,shares:half*2n-2n,routes:[route,[]],maxSpend:[half-1n,1n]};
 const run=async(l,account,status,o={},n=1n)=>send("run",[n,(await now())+100n,{...order,...o},pack(l)],account,v,status),list=[a,b].sort();
 await run([a],operator,"reverted");await run([a,a],operator,"reverted");await run(list,owner,"reverted");
 await run(list,operator,"reverted",{minToken:parseEther("3")});await run(list,operator,"reverted",{shares:1n});await run(list,operator,"reverted",{hype:one*2n});
 await run(list,operator,"reverted",{maxSpend:[half,1n]});await run(list,operator,"reverted",{routes:[[{...route[0],hooks:zeroAddress}],[]]});
 const s0=await p.readContract({address:fake,abi:c.Token.abi,functionName:"totalSupply"});
 await run(list,operator,"success");await run(list,operator,"reverted");
 const bal=(address,arg)=>p.readContract({address,abi:c.Token.abi,functionName:"balanceOf",args:[arg]}),look=functionName=>p.readContract({address:v,abi,functionName});
 assert.equal(await p.readContract({address:fake,abi:c.Token.abi,functionName:"totalSupply"}),s0);assert.equal(await bal(fake,v),0n);assert.equal(await look("totalBurned"),half*4n);
 const weights=list.map(x=>x===a?300n:100n);
 await send("pay",[1n,0n,list,[1n,1n]],operator,v,"reverted");
 await send("pay",[1n,0n,list,weights],b);
 await send("pay",[1n,0n,list,weights],operator,v,"reverted");
 assert.equal(await bal(fake,a),300n);assert.equal(await bal(basket,a),order.shares*300n/400n);assert.equal(await bal(basket,b),order.shares*100n/400n);
 console.log("PASS claim, half burned to zero, baskets paid 75/25, coverage, caller, prices, cap, replay and fake pool limits");

 // One holder that refuses payment must not stop the other 5,002.
 const n=5000;
 await rpc("evm_increaseTime",[3601]);await rpc("evm_mine");
 for(let i=0;i<n;i+=250)await send("seed",[100000+i,250],owner,fake);
 await send("mint",[shut,one],owner,fake);await send("close",[shut],owner,basket);
 await rpc("anvil_setBalance",[v,"0x"+one.toString(16)]);
 const all=Array.from({length:n},(_,i)=>"0x"+(100000+i).toString(16).padStart(40,"0")).concat(list,shut).sort();
 const snap=await run(all,operator,"success",{},2n);
 console.log("Snapshot",all.length,"holders",snap.gasUsed,"gas");
 const events=await p.getContractEvents({address:v,abi,eventName:"Snapshot",fromBlock:snap.blockNumber,toBlock:snap.blockNumber});
 assert.equal(await look("pending"),BigInt(events.length));
 let gas=0n,seen=0;
 await send("transfer",[b,1n],a,fake);
 for(const ev of events.reverse()){
  const {index,holders,balances}=ev.args;
  seen+=holders.length;gas+=(await send("pay",[2n,index,holders,balances],operator)).gasUsed
 }
 assert.equal(await look("pending"),0n);assert.equal(seen,5003);
 assert.ok(await bal(basket,all[0])>0n&&await bal(basket,all[n-1])>0n);assert.equal(await bal(basket,shut),0n);
 const skipped=await p.getContractEvents({address:v,abi,eventName:"Skipped",fromBlock:snap.blockNumber});assert.equal(skipped.length,1);assert.equal(skipped[0].args.recipient.toLowerCase(),shut);
 console.log("PASS",events.length,"batches in reverse order. One refusing wallet skipped, everyone else paid. Pay gas",gas);
 await send("recover",[zeroAddress,1n],owner,v,"reverted");await send("configure",[operator,none,true]);
 await send("recover",[basket,1n],a,v,"reverted");
 // What is set aside for a holder stays theirs, also from the owner.
 const kept=skipped[0].args.shares,own=await bal(basket,v);assert.equal(await look("owedTotal"),kept);await send("recover",[basket,own-kept+1n],owner,v,"reverted");if(own>kept)await send("recover",[basket,own-kept]);
  console.log("PASS paused-only owner withdrawal, holders' baskets protected");

 // Small amounts wait for their holder, then go out together. Gas refills stay inside the purse and the daily limit.
 await send("configure",[operator,rules({minPay:parseEther("0.0003")}),false]);
 await rpc("anvil_setBalance",[v,"0x"+(one*9n).toString(16)]);await rpc("anvil_setBalance",[operator,"0x"+(one*9n).toString(16)]);
 const poor=all[0],had=await bal(basket,poor);let waited=0,round=2n;
 for(let h=0;h<3;h++){
  await rpc("evm_increaseTime",[3601]);await rpc("evm_mine");round++;
  const r=await run(all,operator,"success",{},round),evs=await p.getContractEvents({address:v,abi,eventName:"Snapshot",fromBlock:r.blockNumber,toBlock:r.blockNumber});
  for(const ev of evs)await send("pay",[round,ev.args.index,ev.args.holders,ev.args.balances],b);
  if(await bal(basket,poor)===had)waited++;
 }
 const fair=order.shares*3n*one/await look("eligible");
 assert.ok(waited>=1,"nothing waited");assert.ok(await bal(basket,poor)+await p.readContract({address:v,abi,functionName:"owed",args:[poor]})-had>=fair-3n);
 console.log("PASS small payouts waited",waited,"round(s), none lost");
 await rpc("anvil_setBalance",[operator,"0x"+(one/5n).toString(16)]);
 await send("refuel",[one/2n],operator,v,"reverted");await send("refuel",[one/10n],owner,v,"reverted");await send("refuel",[one/4n],operator);
 await rpc("anvil_setBalance",[operator,"0x"+(one/5n).toString(16)]);await send("refuel",[one/4n],operator);await rpc("anvil_setBalance",[operator,"0x"+(one/5n).toString(16)]);await send("refuel",[one/4n],operator);
 await rpc("anvil_setBalance",[operator,"0x"+(one/5n).toString(16)]);await send("refuel",[one/4n],operator);await rpc("anvil_setBalance",[operator,"0x"+(one/5n).toString(16)]);await send("refuel",[1n],operator,v,"reverted");
 console.log("PASS purse size and daily gas limit");
}finally{anvil.kill()}
