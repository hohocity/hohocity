// Test the built client against an isolated public-feed fixture and simulated wallet.
import {encodeAbiParameters, toHex} from 'viem';
import {chromium} from 'playwright-core';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,args:process.env.GPU?['--use-angle=d3d11','--enable-gpu','--force_high_performance_gpu']:['--enable-unsafe-swiftshader']});
try{
const page=await browser.newPage({viewport:process.env.MOBILE?{width:390,height:844}:{width:1440,height:900},hasTouch:!!process.env.MOBILE});
const errors=[],clips=[];
page.on('pageerror',e=>{errors.push(e.message);console.log(e.message)});
page.on('request',r=>{if(r.url().includes('/audio/'))clips.push(r.url().split('/').at(-1))});
const legs=JSON.parse(readFileSync('data/recipe.json')).legs.map(l=>({...l,reward:!!l.reward,img:null,quote:{s:'HYPE',usd:15}}));
const state={legs,sack:null,sackHolders:[],counts:[],ambient:{vol24Usd:20000,traders1h:6,recipeUsd:10,rewards24Usd:1234}};
let simulated=0;
const contracts=JSON.parse(readFileSync("src/elysium.json"));
if(process.env.WALLET){
 // No external transport. Test construct / simulate / cancel, no signing.
 state.at=Date.now();state.sack={symbol:"SACK",address:"0x"+"9".repeat(40),value:{hype:"0.2",trusted:true,usd:3},holders:1};
 await page.addInitScript(()=>{
   localStorage.setItem("np.wallet","0x"+"5".repeat(40));
   const account="0x"+"1".repeat(40);
   let connected=false;
   window.orders=[];
   window.ethereum={request:async({method,params})=>{
     if(method==='eth_chainId')return "0x"+(99901).toString(16);
     if(method==='eth_requestAccounts'){connected=true;return [account];}
     if(method==='eth_accounts')return connected?[account]:[];
     if(method==='wallet_switchEthereumChain')return null;
     if(method==='eth_sendTransaction'){
       window.orders.push(params[0]);
       throw Object.assign(new Error('Declined in test wallet'),{code:4001});
     }
     throw Error("No mock for "+method);
   }};
 });
}
await page.route('**/*',r=>{
 const u=new URL(r.request().url());
 if(u.hostname==='127.0.0.1')return r.continue();
 if(process.env.LIVE&&r.request().method()==="GET"&&(u.hostname==="api.montramarkets.xyz"||u.hostname==="hohocity.xyz"&&/^\/api\/(np\/state|img)/.test(u.pathname)))return r.continue();
 if(process.env.WALLET && u.hostname==='rpc.montramarkets.xyz'){
    const {id,method,params}=r.request().postDataJSON();
    let result;
    if(method==="eth_chainId")result=toHex(99901);
    else if(method==="eth_getCode")result="0x";
    else if(method==="eth_getBalance")result=toHex(10n**20n);
    else if(method==="eth_blockNumber")result="0x16666";
    else if(method==="eth_estimateGas")result="0x7a120";
    else if(method==="eth_gasPrice")result="0x989680";
    else if(method==="eth_call"){
      const {to,data}=params[0];
      if(to===contracts.registry){
        const k=Buffer.from(data.slice(10),"hex").toString().replaceAll("\0","");
        result=encodeAbiParameters([{type:"address"}],[contracts[k]]);
      }else if(to===contracts.compositeFactory)result=toHex(1n,{size:32});
      else if(to===contracts.quoter)result=encodeAbiParameters([{type:"uint256"},{type:"uint256"}],[data.startsWith("0x")?1000000000000000n:0n,200000n]);
      else if(to===contracts.universalRouter){simulated++;result="0x"}
      else if(data.startsWith("0xdd62ed3e"))result=toHex(0n,{size:32});
      else result=encodeAbiParameters([{type:"uint256"}],[100000000000000000000n]);
    }else throw Error("Unexpected RPC "+method);
    return r.fulfill({json:{id,jsonrpc:'2.0',result},headers:{'Access-Control-Allow-Origin':'*'}});
 }
 if(process.env.WALLET && u.hostname==='api.montramarkets.xyz'){
    const address=u.searchParams.get("search"),zero="0x"+"0".repeat(40);
    return r.fulfill({json:{assets:[{address,route:{hops:[{currency0:zero,currency1:address,hooks:zero,fee:3000,tickSpacing:60}]}}]},headers:{'Access-Control-Allow-Origin':'*'}});
 }
 if(u.pathname.startsWith('/api/np/'))return r.fulfill({json:u.pathname.endsWith('/state')?state:{events:[]},headers:{'Access-Control-Allow-Origin':'*'}});
 return r.abort();
});
await page.addInitScript(()=>{
 window.EventSource=class extends EventTarget{constructor(){super();window.ev=this;setTimeout(()=>this.dispatchEvent(new Event('open')),0)}};
 window.trigger=(kind,usd,tok,record=false)=>ev.dispatchEvent(new MessageEvent('ev',{data:JSON.stringify({id:Date.now(),kind,usd,tok,amt:42,sym:'BLOB',tx:'0x'+({sell:'b',buy:'a',mint:'c',burn:'d',buyback:'e'}[kind]||'f').repeat(64),t:Date.now(),wallet:'0xabcdef0000000000000000000000000000000000',x:{dailyRecord:record}})}));
});
await page.goto((process.env.TOWN_URL||'http://127.0.0.1:5195')+'/?time=0.81');
await page.locator('.title .btn-foil').click({timeout:60000});
await page.waitForSelector('.quest');
const snap=name=>page.screenshot({path:'shots/'+(process.env.MOBILE?'phone-':'')+name+'.jpg',quality:94});
if(process.env.WALLET){
 await page.keyboard.press('b');
 await page.getByRole("button",{name:"Token",exact:true}).click();
 await page.getByText("Connect wallet",{exact:true}).click();
 await page.getByText("Review buy",{exact:true}).click();
 const slip=page.locator(".order-slip").first();
 await slip.locator(".cut-line").waitFor({timeout:9000});
 assert.match(await slip.innerText(),/Exchange cut · 1%/);
 assert.doesNotMatch(await slip.innerText(),/0x62D69839/i);
 await slip.locator("summary").click();
 assert.match(await slip.innerText(),/0x62D69839565726f9bdb1c3822bf95e3A0765da26/i);
 await slip.locator("summary").click();
 await page.getByText("Buy BLOB · Confirm",{exact:true}).click({timeout:9000});
 await page.waitForFunction(()=>window.orders.length);
 const orders=await page.evaluate(()=>orders);
 assert.equal(orders.length,1);assert.equal(orders[0].from,'0x'+'1'.repeat(40));
 assert.equal(orders[0].value,toHex(100000000000000000n));
 assert.equal(orders[0].to,contracts.universalRouter);
 assert.ok(orders[0].data.endsWith("484f484f484f4c44"));
 assert.equal(simulated,1);
 assert.equal(await page.evaluate(()=>__live.deliveries.length),0);
 await page.locator(".shop-chips button").filter({hasText:/^Token$/}).click();
 await page.getByText("Sell",{exact:true}).click();
 await page.getByLabel("BLOB amount").fill("120");
 await page.getByText("Review sell",{exact:true}).click();
 await page.getByText(/Insufficient BLOB/).waitFor({timeout:4500});
 await page.getByLabel("BLOB amount").fill("1");
 await page.getByText("Review sell",{exact:true}).click();
 await page.getByText(/Approve token for Permit2/).waitFor({timeout:7000});
 assert.equal(await page.evaluate(()=>orders.length),1);
 console.log("OK sell balance and Permit2 allowance gates");
 await page.getByRole("button",{name:"Create composite",exact:true}).click();
 await page.getByText("SACK template",{exact:true}).click();
 await page.getByLabel("Ticker suffix").fill("STAR");
 const weight=page.getByLabel("BLOB percent");
 await weight.fill("24");assert.ok(await page.getByText("Review creation",{exact:true}).isDisabled());
 await weight.fill("30");await page.getByText("Review creation",{exact:true}).click();
 await page.getByText("Create composite · Confirm",{exact:true}).click({timeout:9000});
 await page.waitForFunction(()=>window.orders.length===2);
 const tx=await page.evaluate(()=>window.orders[1]);
 assert.ok(!tx.to&&tx.data.startsWith(JSON.parse(readFileSync("src/assembler.json")).init));
 assert.ok(BigInt(tx.value)<=10n**17n);
 await page.getByRole("button",{name:"SACK",exact:true}).click();
 await page.getByText("SACK tools",{exact:true}).click();
 await page.getByRole("button",{name:"Prepare SACK",exact:true}).click();
 await page.getByText("Review seed",{exact:true}).click();
 await page.getByText("Prepare SACK · Confirm",{exact:true}).click({timeout:9000});
 await page.waitForFunction(()=>window.orders.length===3);
 assert.equal(await page.evaluate(()=>__live.deliveries.length),0);
 console.log("OK one wallet request for custom creation and one for Prepare SACK, no purchase on cancellation");
 assert.deepEqual(errors,[]);
 console.log("OK token buy in one wallet request, invalid weights rejected, no delivery on cancellation");
 await page.keyboard.press('Escape');
}
if(process.env.MARKET){
 await page.keyboard.press('b');
 await page.waitForSelector('.shop');
 await page.waitForTimeout(580);
 await page.getByRole('button',{name:"SACK six",exact:true}).click();
 assert.equal(await page.locator('.shop ul button').count(),6);
 await page.locator('.shop-book ul').getByRole('button',{name:/CHAMELEON/}).click();
 await page.getByRole('button',{name:'0.5',exact:true}).click();
 if(process.env.LIVE)await page.waitForSelector(".candle[data-ready=true] canvas",{timeout:16000});
 await snap('market');
 await page.locator(".shop-chips button").filter({hasText:/^SACK$/}).click();
 await page.getByText("SACK tools",{exact:true}).click();await page.getByText('Watch packing').click();
 await page.waitForTimeout(2450);
 await snap('wrapping');
 await page.waitForTimeout(3650);
 await snap('wrapped');
 await page.waitForSelector('.shop',{timeout:6500});
 assert.equal(await page.locator('.shop-amt input').inputValue(),'0.5');
 await page.keyboard.press('Escape');
 await page.waitForSelector('.quest');
 assert.equal(await page.locator('.menu,.shop').count(),0);
 assert.deepEqual(errors,[]);
 console.log("OK six market rows, allocation, workshop preview and return");
}
const contract=legs.find(l=>l.s==='BLOB').a;
await page.evaluate(tok=>{
 ev.dispatchEvent(new MessageEvent('ev',{data:JSON.stringify({kind:'buy',t:Date.now()-3600000,tok,usd:500,tx:'0x'+'6'.repeat(64)})}));
 trigger('buy',9.99,tok);trigger('sell',12000,tok);trigger('buy',19,'0x1234')},contract);
await page.waitForTimeout(1000);
assert.equal(await page.locator('.toast,.scard,.banner').count(),0);
await page.evaluate(tok=>trigger('buy',10,tok,true),contract);
const notification=await page.waitForFunction(()=>document.querySelector('.toast')?.textContent,null,{timeout:10000});
assert.match(await notification.jsonValue(),/BLOB.*\$10/);
console.log("OK $10 BLOB, silent sells and threshold");
await page.waitForTimeout(440);
await page.screenshot({path:'shots/buy-10.jpg',quality:94});
await page.keyboard.press('v');
await page.waitForSelector('.banner',{timeout:15000});
await page.waitForTimeout(1500);
await page.screenshot({path:'shots/record.jpg',quality:94});
console.log('audio requested',clips);
assert.ok(clips.includes('piece_23.mp3'));
assert.ok(!clips.some(n=>/piece_(0\d|1[0-7])\.mp3|krampus|sting_sell/.test(n)));
if(process.env.SCENES){
 await page.keyboard.press("v");
 for(const [kind,token,pattern] of [["burn",contract,/burned 42 BLOB/],["buyback",legs.find(l=>l.s==="MONTRA").a,/burned 42 MONTRA/],["mint",null,/minted 42 SACK/]]){
   await page.evaluate(([kind,token])=>{trigger(kind,52,token);trigger(kind,52,token)},[kind,token]);
   const toast=page.locator(".toast").filter({hasText:pattern});
   await toast.waitFor({timeout:19000});
   assert.equal(await toast.count(),1);
   await page.keyboard.press("g");await page.waitForTimeout(2350);await snap("live-"+kind);await page.keyboard.press("g");
   console.log("OK",kind,await toast.textContent());
 }
 await page.keyboard.press("Escape");
 await page.getByRole("button",{name:"Live activity",exact:true}).click();
 assert.equal(await page.locator(".dispatch").count(),4);
 console.log("OK transaction ledger, duplicate suppression and follow control");
}
assert.deepEqual(errors,[]);
}finally{await browser.close()}
