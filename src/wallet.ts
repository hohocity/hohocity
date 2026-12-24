import {plannedVault,selectTreasury,treasury,charged,cityFee,budgetAfterFee} from "./cityFee.ts";
import buyInit from "./buy-init.json" with {type:"json"};
import exitInit from "./exit-init.json" with {type:"json"};
// Wallet actions, all signed by the visitor in their own wallet: buy SACK with HYPE (the composites zap), redeem it
// for the tokens inside, and ring the bell (harvest: anyone may call it; it collects every claim leg's rewards).
// Nothing is sent without the wallet's own confirmation, and every buy is simulated first to set its spending caps.
import {sendAtomic,supportsAtomic} from "./atomic.ts";
import {resolveMarket,type Market} from "./markets.ts";
import {wrap} from "./catalog.ts";
import {customSeed,type Listing} from "./catalog.ts";
import basket from "./basket.json" with {type:"json"};
import { isAddress, createPublicClient, createWalletClient, custom, defineChain, http, parseAbi, type Address } from "viem";

export const elysium = defineChain({
  id: 99901, name: "Elysium", nativeCurrency: { name: "HYPE", symbol: "HYPE", decimals: 18 },
  rpcUrls: { default: { http: ["https://rpc.montramarkets.xyz"] } },
});
export const pub = createPublicClient({ chain: elysium, transport: http() });
import {encodeAbiParameters,decodeAbiParameters,getContractAddress,formatUnits,decodeFunctionData,encodeFunctionData,formatEther,toEventSelector,type TransactionReceipt} from "viem";
import {verifyVenue,six,split,quoteLeg,minimum,order,router,permit,zap,pools,type Call,type Fill} from "./router.ts";
import {assets as seedAssets,checkFactory,recipe,held,assemble,costs,total,factory,sack,label,priceOut,creation,vaultAbi} from "./seed.ts";
export const SACK_ADDRESS=sack;
export const explorer=(hash:string)=>{
  const base=import.meta.env?.VITE_ELYSIUM_EXPLORER as string|undefined;
  return base && /^https:\/\/[\w.-]+\/?$/.test(base)?base.replace(/\/$/,"")+"/tx/"+hash:null;
};
const COMPOSITE = parseAbi([
  "function assets() view returns (address[])",
  "function previewMint(uint256 shares) view returns (uint256[])",
  "function mint(uint256 shares,address to,uint256[] maxIn) returns (uint256[])",
  "function claimMask() view returns (uint256)",
  "function balanceOf(address) view returns (uint256)",
  "function totalSupply() view returns (uint256)",
  "function harvest(uint256 mask)",
  "function redeem(uint256 shares, address to, uint256 skipMask, uint256[] minOut) returns (uint256[])",
  "function approve(address spender, uint256 amount) returns (bool)",
  "function allowance(address owner, address spender) view returns (uint256)",
]);
export const ZAP_ABI = parseAbi([
  "struct PoolKey { address currency0; address currency1; uint24 fee; int24 tickSpacing; address hooks; }",
  "struct Buy { address composite; uint256 shares; PoolKey[][] routes; uint256[] maxSpend; address to; uint256 deadline; }",
  "struct Sell { address composite; uint256 shares; uint256 skipMask; uint256[] minAssets; PoolKey[][] routes; uint256[] minOut; address to; uint256 deadline; }",
  "function zapIn(Buy b) payable returns (uint256[] spent)",
  "function zapOut(Sell s) returns (uint256[] amounts, uint256[] out)",
]);

type Eth = {
  on?: (event:string,fn:(accounts:Address[])=>void)=>void;
  removeListener?: (event:string,fn:(accounts:Address[])=>void)=>void;
  request: (a: { method: string; params?: unknown[] }) => Promise<unknown> };
const eth = () => (window as unknown as { ethereum?: Eth }).ethereum;

export const canBatch=(a:Address)=>supportsAtomic(eth(),a);

export async function connect(): Promise<Address> {
  const e = eth();
  if (!e) throw new Error("No browser wallet found. Paste your address to see your house, or open this page in a wallet's browser.");
  const [a] = (await e.request({ method: "eth_requestAccounts" })) as Address[];
  if (!a || !isAddress(a)) throw new Error("Choose a wallet account to continue.");
  return a;
}

// An address saved in the house finder does not establish a wallet session.
export function observeAccount(change:(a:Address|null)=>void) {
  const provider=eth();
  if(!provider){change(null);return;}
  let current=true;
  const listen=(accounts:Address[])=>{
    if(current) change(accounts?.[0]&&isAddress(accounts[0])?accounts[0]:null);
  };
  provider.on?.("accountsChanged",listen);
  provider.request({method:"eth_accounts"}).then(a=>listen(a as Address[])).catch(()=>listen([]));
  return ()=>{current=false;provider.removeListener?.("accountsChanged",listen);};
}
function checkAccount(actual:Address,expected?:Address){
  if(!actual || expected && expected.toLowerCase()!==actual.toLowerCase())
    throw new Error("Wallet account changed. Check the address and try again.");
}
async function walletClient() {
  const e = eth();
  if (!e) throw new Error("No browser wallet found.");
  const hex = "0x" + elysium.id.toString(16);
  try { await e.request({ method: "wallet_switchEthereumChain", params: [{ chainId: hex }] }); }
  catch (err) {
    if ((err as { code?: number }).code === 4902) await e.request({ method: "wallet_addEthereumChain", params: [{ chainId: hex, chainName: "Elysium", nativeCurrency: elysium.nativeCurrency, rpcUrls: elysium.rpcUrls.default.http }] });
    else throw err;
    await e.request({method:"wallet_switchEthereumChain",params:[{chainId:hex}]});
  }
  const [account] = (await e.request({ method: "eth_requestAccounts" })) as Address[];
  return { wc: createWalletClient({ chain: elysium, transport: custom(e), account }), account };
}

export const balance=(address:Address,who:Address)=>pub.readContract({address,abi:COMPOSITE,functionName:"balanceOf",args:[who]});
export const fmt=(v:bigint)=>Number(formatEther(v)).toLocaleString("en-US",{maximumSignificantDigits:7});
const permitAbi=parseAbi([
  "function allowance(address,address,address) view returns (uint160,uint48,uint48)",
  "function approve(address,address,uint160,uint48)"
]);
type Credit={token:Address;min:bigint};
type FeeTransfer={token:Address;amount:bigint;label:string};
const feeAbi=parseAbi(["function transfer(address to,uint256 amount) returns(bool)"]);
export type Ticket={exit?:{nonce:number;token:Address;fee:bigint};brief?:string[];cut?:string;fees?:FeeTransfer[];nativeFeeCap?:bigint;batch?:{calls:Call[];token:Address;amount:bigint};credits?:Credit[];units?:bigint[];seed?:boolean;launch?:boolean;account:Address;expires:number;action:string;call:Call;summary:string[];fills?:Fill[];approval?:boolean;gas:bigint;composite:boolean;purchase:boolean};
const EXIT=[{type:"tuple",components:[{name:"composite",type:"address"},{name:"shares",type:"uint256"},{name:"skipMask",type:"uint256"},{name:"minAssets",type:"uint256[]"},
  {name:"routes",type:"tuple[][]",components:[{name:"currency0",type:"address"},{name:"currency1",type:"address"},{name:"fee",type:"uint24"},{name:"tickSpacing",type:"int24"},{name:"hooks",type:"address"}]},
  {name:"minOut",type:"uint256[]"},{name:"to",type:"address"},{name:"deadline",type:"uint256"}]},{type:"uint256"},{type:"bool"},{type:"bool"}] as const;
type Side="Buy"|"Sell"|"Redeem"|"Collect"|"Mint";
export type Request={combineApprovals?:boolean;sackPool?:boolean;atomic?:boolean;market?:Market;viaBasket?:boolean;picks?:Listing[];manual?:bigint[];account:Address;mode:"SACK"|"Split"|"Token"|"Prepare"|"Create";ticker?:string;held?:boolean;units?:bigint[];symbol:string;side:Side;amount:bigint;bps:number;weights:number[]};
async function approval(account:Address,token:Address,v:bigint,composite:boolean,symbol:string){
  const spender=composite?zap:permit;
  const approved=await pub.readContract({address:token,abi:COMPOSITE,functionName:"allowance",args:[account,spender]});
  if(approved<v)return {action:composite?"Approve "+symbol+" for zap":"Approve token for Permit2",call:{to:token,value:0n,data:encodeFunctionData({abi:COMPOSITE,functionName:"approve",args:[spender,v]})}};
  if(composite)return;
  const [cap,expiry]=await pub.readContract({address:permit,abi:permitAbi,functionName:"allowance",args:[account,token,router]});
  const now=Math.floor(Date.now()/1000);
  if(cap<v||expiry<now+180)return {action:"Authorize router · 10 min",call:{to:permit,value:0n,data:encodeFunctionData({abi:permitAbi,functionName:"approve",args:[token,router,v,now+600]})}};
}
async function sackAssets(address:Address){
  if(address.toLowerCase()!==SACK_ADDRESS)throw Error("SACK is not bound to a reviewed address.");
  const assets=await pub.readContract({address,abi:COMPOSITE,functionName:"assets"}); 
  if(assets.length!==basket.length || basket.some((l,i)=>assets[i]?.toLowerCase()!==l.a))
    throw Error("Unexpected SACK basket. Trading paused.");
  const mask=await pub.readContract({address,abi:COMPOSITE,functionName:"claimMask"});
  const expected=assets.reduce((m,a,i)=>basket.find(l=>l.a===a.toLowerCase())?.claim?m|(1n<<BigInt(i)):m,0n);
  if(mask!==expected)throw Error("Unexpected reward configuration. Trading paused.");
  return assets;
}
export async function mintCost(block:bigint){
  const amounts=await pub.readContract({address:sack,abi:COMPOSITE,functionName:"previewMint",args:[10n**18n],blockNumber:block});
  if(amounts.length!==basket.length||amounts.some(x=>x===0n))throw Error("Missing mint requirements.");
  return total(await costs(pub,amounts,block));
}
export async function review(r:Request):Promise<Ticket>{
  const {account,mode,side,amount:gross,bps,weights}=r;
  const native=side==="Buy"&&mode!=="Prepare"&&!(mode==="Create"&&r.held);
  const inKind=side==="Redeem"||side==="Mint"||mode==="Create"&&r.held;
  const atomicRequired="An atomic-capable Elysium wallet is required for this operation. No separate fee transfer will be requested.";
  if(inKind&&side!=="Redeem"&&!r.atomic)throw Error(atomicRequired);
  if((side==="Sell"||side==="Redeem"||side==="Mint"||native)&&gross<100n)throw Error("Amount below the minimum for a 1% fee.");
  const debitFee=side==="Redeem"?cityFee(gross):0n;
  let v=native?budgetAfterFee(gross):gross-debitFee;
  if(r.market&&(mode!=="Token"||r.symbol!==r.market.symbol||r.market.address.toLowerCase()===SACK_ADDRESS))throw Error("Choose the SACK tab for Santa’s Sack.");
  const composite=mode==="SACK", sell=side==="Sell";
  if(side!=="Collect" && mode!=="Prepare" && (v<=0n||gross>=2n**128n))throw Error("Enter a valid amount.");
  if(!composite&&side!=="Buy"&&!(mode==="Token"&&sell))throw Error("Unsupported operation.");
  minimum(10000n,bps);
  const leg=six.find(l=>l.s===r.symbol);
  const token=(composite?SACK_ADDRESS:r.market?.address??leg?.a) as Address;
  if(!isAddress(token))throw Error("Token unavailable.");
  const symbol=composite?"SACK":r.symbol;
  const expires=Date.now()+60000;
  const deadline=BigInt(Math.floor(expires/1000)+90);
  const launch=mode==="Create",prepare=mode==="Prepare",seed=launch||prepare;
  selectTreasury(await pub.getCode({address:plannedVault}));
  if(seed||composite||r.market)await checkFactory(pub);else await verifyVenue(pub);
  const assets=composite?await sackAssets(token):[];
  let credits:Credit[]=[];
  let fees:FeeTransfer[]=[];
  function shareFee(amount:bigint){
    if(amount)fees=[{token,amount,label:formatEther(amount)+" "+symbol}];
  }
  async function heldFees(coins:Address[],units:bigint[]){
    if(!r.atomic)throw Error(atomicRequired);
    fees=await Promise.all(coins.map(async(token,i)=>{
      const amount=cityFee(units[i]);
      const [funds,decimals]=await Promise.all([balance(token,account),pub.readContract({address:token,abi:parseAbi(["function decimals() view returns(uint8)"]),functionName:"decimals"})]);
      if(funds<units[i]+amount)throw Error("Leave 1% extra in your wallet for "+token);
      return {token,amount,label:formatUnits(amount,decimals)+" · "+token};
    }));
  }
  const displayFees=(lines:string[])=>{
    if(fees.length)lines.push("Ho Ho City · 1% → "+treasury,...fees.map(f=>"Fee · "+f.label));
    else if((inKind||sell)&&!fee)throw Error("Cannot settle a 1% fee on this amount.");
  };
  let fee=0n,feeTicker="HYPE",precision=18;
  const feeText=()=>"Ho Ho City · 1% · "+formatUnits(fee,precision)+" "+feeTicker+" → "+treasury;
  const cutLabel=(cap?:bigint)=>cap!=null?"Up to "+formatEther(cap)+" HYPE":fees.length>1?"Per asset":fees[0]?.label??(fee?formatUnits(fee,precision)+" "+feeTicker:undefined);
  const finish=async(call:Call,action:string,summary:string[],fills?:Fill[],approval=false):Promise<Ticket>=>{
    const brief=approval?summary.slice(0,2):seed?summary.filter(line=>line.startsWith("Receive ")):
      action==="Redeem SACK"?["Receive basket assets · "+summary.length]:
      action==="Collect rewards"?summary:!call.to&&call.value?["Receive "+summary[0]]:
      summary.filter(line=>/^(Expected |Minimum |Price impact |Net )/.test(line));
    // Optional public attribution. Only value-bearing purchases get a tag.
    // It is part of the call we estimate, simulate, review and send.
    if(r.market)summary=[r.market.kind==="composite"?"Montra composite":"Montra token",symbol+" · "+token,...summary];
    if(!seed&&side==="Buy"&&!approval)call={...call,data:`${call.data}484f484f484f4c44`};
    let nativeFeeCap:bigint|undefined;
    if(!approval&&!call.to&&call.value){
      nativeFeeCap=cityFee(call.value);
      call={...call,value:charged(call.value)};
      if(!prepare&&call.value>gross)throw Error("Fee and maximum swap cost exceed your budget.");
      summary.push("Ho Ho City · 1% of actual spend · max "+formatEther(nativeFeeCap)+" HYPE → "+treasury,"Total cap including fee · "+formatEther(call.value)+" HYPE");
    }else if(fee&&!approval)summary.push(feeText());
    if(!approval)displayFees(summary);
    const funds=await pub.getBalance({address:account});
    if(funds<=call.value)throw Error("Need "+fmt(call.value)+" HYPE plus gas. Available "+fmt(funds)+" HYPE.");
    const [gas,gasPrice]=await Promise.all([pub.estimateGas({...call,account}),pub.getGasPrice()]);
    if(Date.now()>=expires)throw Error("Quote timed out. Refresh to try again.");
    if(funds<call.value+gas*115n/100n*gasPrice)throw Error("Leave at least "+fmt(gas*115n/100n*gasPrice)+" HYPE free for gas.");
    if(!approval&&side==="Buy"&&fills)credits=fills.map(({token,min})=>({token,min}));
    return {brief,cut:approval?undefined:cutLabel(nativeFeeCap),fees:approval?undefined:fees,nativeFeeCap,credits,call,action,account,expires,summary,fills,approval,gas:gas*gasPrice,composite:composite||!!r.market,seed,launch:launch&&!approval,purchase:!seed&&side==="Buy"&&!approval};
  };
  if(seed){
    const ticker=launch?r.ticker??"":"";
    const title=launch?label(ticker).join(" · "):"Prepare SACK";
    const block=await pub.getBlockNumber({cacheTime:0});
    if(launch&&r.picks){
      if(r.held!==!!r.manual)throw Error("Check the funding method.");
      const {assets,units,lines,call}=await customSeed(pub,r.picks,weights,ticker,v,bps,block,deadline,r.held?r.units:undefined,r.manual);
      if(r.held){
        await heldFees(assets,units);
        const balances=await Promise.all(assets.map(a=>balance(a,account)));
        const short=balances.findIndex((b,i)=>b<units[i]);
        if(short>=0)throw Error("Required in wallet · "+lines[short]);
        const approvals=await Promise.all(assets.map(address=>pub.readContract({address,abi:COMPOSITE,functionName:"allowance",args:[account,factory]})));
        const i=units.findIndex((u,i)=>approvals[i]<u);
        if(i>=0)return {...await finish({to:assets[i],value:0n,data:encodeFunctionData({abi:COMPOSITE,functionName:"approve",args:[factory,units[i]]})},"Approve asset",[lines[i],"Factory · "+factory],undefined,true),units};
      }
      return finish(call,"Create composite",[title,r.held?"From your holdings":"Maximum "+formatEther(call.value)+" HYPE · Unused funds return to your wallet","Receive 0.999 shares · 0.001 locked",...lines]);
    }
    const units=launch?(r.held&&r.units?r.units:await recipe(pub,v,weights,bps,block)):basket.map(l=>BigInt(l.units)+(BigInt(l.units)+99n)/100n); // and the 1% a launch from held assets needs
    const available=r.held?await Promise.all(seedAssets.map(t=>balance(t,account))):units.map(()=>0n);
    const needs=units.map((u,i)=>available[i]>=u?0n:u-available[i]);
    const breakdown=(list:bigint[])=>list.map((n,i)=>formatEther(n)+" "+basket[i].s);
    if(launch&&r.held){
      if(needs.some(Boolean))throw Error("Short of "+breakdown(needs).filter((_,i)=>needs[i]).join(", ")+". Use HYPE funding or change the seed.");
      await heldFees(seedAssets,units);
      const allowances=await Promise.all(seedAssets.map(address=>pub.readContract({address,abi:COMPOSITE,functionName:"allowance",args:[account,factory]})));
      const i=units.findIndex((n,i)=>n>allowances[i]);
      if(i!==-1)return {...await finish({to:seedAssets[i],value:0n,data:encodeFunctionData({abi:COMPOSITE,functionName:"approve",args:[factory,units[i]]})},"Approve "+basket[i].s,["Allowance only · "+breakdown(units)[i],"Factory · "+factory],undefined,true),units};
      return finish(held(ticker,units),"Create composite",[title,"Receive 0.999 shares · 0.001 locked",...breakdown(units)]);
    }
    const prices=await costs(pub,needs,block),call=assemble(ticker,needs,prices,bps,deadline);
    if(launch&&call.value>v)throw Error("Funding caps exceed the budget. Refresh.");
    if(prepare)credits=needs.map((min,i)=>({token:seedAssets[i],min}));
    return finish(call,title==="Prepare SACK"?title:"Create composite",[title,"Expected "+fmt(total(prices))+" HYPE · Max "+formatEther(call.value),"Unused HYPE returns to your wallet",launch?"Receive 0.999 shares · 0.001 locked":"Receive these assets in your wallet",...breakdown(needs)]);
  }
  if(side==="Collect"){
    const mask=await pub.readContract({address:token,abi:COMPOSITE,functionName:"claimMask"});
    return finish({to:token,value:0n,data:encodeFunctionData({abi:COMPOSITE,functionName:"harvest",args:[mask]})},"Collect rewards",["Adds rewards to SACK for every holder. You pay gas."]);
  }
  if(side==="Mint"){
    const amounts=await pub.readContract({address:token,abi:COMPOSITE,functionName:"previewMint",args:[v]});
    if(amounts.length!==assets.length||amounts.some(n=>n===0n))throw Error("Missing mint requirements.");
    const caps=amounts.map(n=>(n*BigInt(10000+bps)+9999n)/10000n);
    const summary=assets.map((a,i)=>basket.find(l=>l.a===a.toLowerCase())!.s+" · max "+formatEther(caps[i]));
    const needed=await Promise.all(assets.map(async(a,i)=>{
      const [funds,allowance]=await Promise.all([balance(a,account),pub.readContract({address:a,abi:COMPOSITE,functionName:"allowance",args:[account,token]})]);
      return {funds,allowance};
    }));
    // Reuse a sufficient prior allowance rather than making its buffer
    // a moving requirement. Never approve more than the available balance.
    needed.forEach(({funds,allowance},i)=>{
      if(allowance>=amounts[i]&&allowance<caps[i])caps[i]=allowance;
      if(funds<caps[i])caps[i]=funds;
    });
    const missing=needed.findIndex((n,i)=>n.funds<amounts[i]);
    if(missing>=0)throw Error("Insufficient assets for "+basket[missing].s+" · requires "+formatEther(amounts[missing])+". Include wrapped HYPE.");
    caps.forEach((cap,i)=>summary[i]=basket[i].s+" · max "+formatEther(cap));
    const next=needed.findIndex((n,i)=>n.allowance<caps[i]);
    if(next>=0){
      const name=basket.find(l=>l.a===assets[next].toLowerCase())!.s;
      const data=encodeFunctionData({abi:COMPOSITE,functionName:"approve",args:[token,caps[next]]});
      return finish({to:assets[next],data,value:0n},"Approve "+name,["Allowance only · "+summary[next],"Spender · "+token,"Review again after each allowance."],undefined,true);
    }
    if(r.atomic)shareFee(cityFee(v));
    credits=[{token,min:v-(fees[0]?.amount??0n)}];
    return finish({to:token,value:0n,data:encodeFunctionData({abi:COMPOSITE,functionName:"mint",args:[v,account,caps]})},"Mint SACK",["Net "+formatEther(credits[0].min)+" SACK",...summary]);
  }
  if(sell||side==="Redeem"){
    if(await balance(token,account)<gross)throw Error("Insufficient "+symbol+" balance.");
  }else if(await pub.getBalance({address:account})<=v)throw Error("Keep enough HYPE for gas.");
  const block=await pub.getBlockNumber({cacheTime:0});
  const direct=composite&&r.sackPool&&(sell||side==="Buy");
  const market=direct?await resolveMarket(pub,{address:token,kind:"composite",symbol,pool:true},block,false):
    r.market?await resolveMarket(pub,r.market,block,r.viaBasket):undefined;
  const zapRoute=composite&&!direct||!!market?.recipe;
  if(!zapRoute){
    fee=sell||native?cityFee(gross):0n;
    if(sell){feeTicker=symbol;precision=market?.decimals??18}
  }
  if(!r.atomic&&(side==="Redeem"||zapRoute&&sell))return leave();
  if(debitFee)shareFee(debitFee);
  if(zapRoute&&sell&&r.atomic){shareFee(cityFee(gross));v=gross-cityFee(gross)}
  const swapAmount=zapRoute?v:gross-fee;
  const checkDepth=(fill:Fill)=>{
    if(direct&&(fill.impact===null||!Number.isFinite(fill.impact)||fill.impact>10))
      throw Error("SACK pool impact "+(fill.impact==null?"unavailable":fill.impact.toFixed(2)+"%")+" · Direct orders require measured impact of 10% or less. Reduce size or choose Via basket.");
  };
  // An ordinary wallet leaves a basket in two confirmations: approve the shares to its own next contract address, then
  // deploy that one-time contract, which pays the 1% in shares and has Montra send the rest to the seller.
  async function leave(){
    fee=cityFee(gross);feeTicker=symbol;precision=18;
    const nonce=await pub.getTransactionCount({address:account,blockTag:"pending"});
    const at=(n:number)=>getContractAddress({from:account,nonce:BigInt(n)});
    if(await pub.readContract({address:token,abi:COMPOSITE,functionName:"allowance",args:[account,at(nonce)]})<gross)
      return finish({to:token,value:0n,data:encodeFunctionData({abi:COMPOSITE,functionName:"approve",args:[at(nonce+1),gross]})},"Approve "+symbol,
        ["Allowance only · "+formatEther(gross)+" "+symbol,"Then confirm the "+(sell?"sale":"redemption"),"Spender · your own next one-time contract · "+at(nonce+1),"Sending another transaction first means approving again."],undefined,true);
    const coins=market?.recipe?.map(l=>l.address)??assets,none=coins.map(()=>0n);
    const shares=gross-fee;
    const build=(minAssets:bigint[],minOut:bigint[],quote:boolean)=>(exitInit.init+encodeAbiParameters(EXIT,[{composite:token,shares,skipMask:0n,minAssets,routes:sell?market?.routes??assets.map(pools):[],minOut,to:account,deadline},fee,sell,quote]).slice(2)) as `0x${string}`;
    const {data}=await pub.call({account,data:build(none,none,true)});
    if(!data)throw Error("No quote for this order. Refresh and try again.");
    const [amounts,out]=decodeAbiParameters([{type:"uint256[]"},{type:"uint256[]"}],data);
    const least=(x:bigint)=>x>1n?minimum(x,bps):x;
    const minAssets=amounts.map(least),minOut=sell?out.map(least):none;
    if(amounts.length!==coins.length||!minAssets.some(Boolean)||sell&&(out.length!==coins.length||!minOut.some(Boolean)))throw Error("Missing basket output.");
    if(!sell)credits=minAssets.map((min,i)=>({token:coins[i] as Address,min}));
    const ticket=await finish({value:0n,data:build([...minAssets],[...minOut],false)},(sell?"Sell ":"Redeem ")+symbol,sell?
      ["Expected · "+fmt(total(out))+" HYPE","Minimum · "+fmt(total(minOut))+" HYPE","One-time contract · leaves no approval behind"]:
      minAssets.map((x,i)=>"Min "+fmt(x)+" "+basket.find(l=>l.a===coins[i].toLowerCase())!.s));
    return {...ticket,exit:{nonce,token,fee}};
  }
  if(market&&market.decimals!==(r.market?.digits??18))throw Error("Token precision has changed. Reopen this market.");
  if(sell){
    const step=await approval(account,token,v,zapRoute,symbol);
    if(step){
      const sale=zapRoute?null:await quoteLeg(pub,token,true,swapAmount,bps,block,market?.venue);
      if(sale)checkDepth(sale);
      if(r.atomic&&r.combineApprovals!==false){
        const calls:Call[]=[step.call];
        const instructions=["One atomic wallet request · sale and exact approvals",formatUnits(v,market?.decimals??18)+" "+symbol+" · "+token];
        let last:Call,minimumHype:bigint;
        if(sale){
          if(step.call.to!==permit){
            calls.push({to:permit,value:0n,data:encodeFunctionData({abi:permitAbi,functionName:"approve",args:[token,router,v,Math.floor(Date.now()/1000)+600]})});
          }
          last=order([sale],true,deadline,market?.venue,fee);
          minimumHype=sale.min;
          instructions.push("Permit2 · "+permit,"Router · "+router+" · 10 min");
        }else{
          const routes=market?.routes??assets.map(pools);
          const coins=market?.recipe?.map(l=>l.address)??assets;
          const {result:redeemed}=await pub.simulateContract({account,address:token,abi:COMPOSITE,functionName:"redeem",args:[v,account,0n,coins.map(()=>0n)],blockNumber:block});
          if(!coins.length||redeemed.length!==coins.length||redeemed.some(x=>x===0n))throw Error("Batch cannot price every asset. Review separately.");
          const minAssets=redeemed.map(n=>n===1n?n:minimum(n,bps));
          const minOut=await Promise.all(coins.map(async (coin,i)=>coin.toLowerCase()===wrap?minAssets[i]:(await quoteLeg(pub,coin,true,redeemed[i],bps,block,routes[i])).min));
          minimumHype=total(minOut);
          last={to:zap,value:0n,data:encodeFunctionData({abi:ZAP_ABI,functionName:"zapOut",args:[{composite:token,to:account,deadline,shares:v,skipMask:0n,minAssets,routes,minOut}]})};
          instructions.push("Montra zap · "+zap);
        }
        for(const call of calls){
          if(call.to===permit)continue;
          const simulated=await pub.call({...call,account});
          if(simulated.data&&simulated.data!=="0x"&&BigInt(simulated.data)!==1n)throw Error("Token refused approval.");
        }
        if(Date.now()>=expires)throw Error("Quote expired. Review again.");
        if(fee)instructions.push(feeText());
        instructions.push("Minimum "+formatEther(minimumHype)+" HYPE","Check the complete simulation and gas in your wallet before signing.");
        displayFees(instructions);
        return {brief:["Approve and sell "+formatUnits(v,market?.decimals??18)+" "+symbol,"Minimum "+formatEther(minimumHype)+" HYPE"],cut:cutLabel(),fees,call:last,batch:{calls:[...calls,last],token,amount:gross},action:"Approve and sell "+symbol,account,expires,summary:instructions,gas:0n,composite:composite||!!r.market,purchase:false};
      }
      return finish(step.call,step.action,["Allowance only · "+formatUnits(v,market?.decimals??18)+" "+symbol,"Spender · "+(step.call.to===permit?router:zapRoute?zap:permit),"Review again after confirmation to continue."],sale&&!market?[sale]:undefined,true);
    }
  }
  if(market?.venue){
    const fill=await quoteLeg(pub,token,sell,swapAmount,bps,block,market.venue);
    checkDepth(fill);
    const output=sell?" HYPE":" "+symbol,dp=sell?18:market.decimals;
    const fmtOut=(x:bigint)=>formatUnits(x,dp)+output;
    const call=order([fill],sell,deadline,market.venue,fee);
    if(!sell)credits=[{token,min:fill.min}];
    return finish(call,side+" "+symbol,["Universal Router · "+market.venue.length+" pools","Expected "+fmtOut(fill.out),"Minimum "+fmtOut(fill.min),
      "Price impact "+(fill.impact==null?"unavailable":fill.impact.toFixed(2)+"%"),"Fees included · "+market.venue.map(h=>h.fee===8388608?"dynamic":h.fee/10000+"%").join(" / ")]);
  }
  if(!zapRoute){
    const parts=split(swapAmount,mode==="Split"?weights:six.map(l=>l.s===symbol?10000:0));
    const fills=await Promise.all(six.flatMap((l,i)=>parts[i]?[quoteLeg(pub,l.a as Address,sell,parts[i],bps,block)]:[]));
    const call=order(fills,sell,deadline,undefined,fee);
    return finish(call,mode==="Split"?"Buy split":side+" "+symbol,[mode==="Split"?"One transaction · individual tokens":"Montra Universal Router"],fills);
  }
  const routes=market?.routes??assets.map(pools);
  const underlying=market?.recipe?.map(l=>l.address)??assets;
  const costOf=async(shares:bigint)=>{
    const amounts=await pub.readContract({address:token,abi:COMPOSITE,functionName:"previewMint",args:[shares],blockNumber:block});
    if(!market?.recipe)return total(await costs(pub,amounts,block));
    if(amounts.length!==underlying.length||amounts.some(n=>!n))throw Error("Missing composite quantities.");
    return total(await Promise.all(market.recipe.map((l,i)=>l.address===wrap?amounts[i]:priceOut(pub,l.address,amounts[i],block,routes[i],l.symbol))));
  };
  const base={composite:token,to:account,routes,deadline};
  const floor=(x:bigint)=>x===1n?1n:x?minimum(x,bps):0n;
  if(side==="Buy"){
    // Price the live mint quantities directly. An indexer can lack
    // a USD mark even though every underlying swap is executable.
    // One share can be worth cents or thousands, so price the actual order and correct it until it fits the budget.
    const fits=v*9950n/BigInt(10000+bps),aim=fits*99n/100n,step=10n**12n;
    let shares=0n;
    for(let size=10n**18n;size>=10n**12n&&!shares;size/=1000n){
      const cost=await costOf(size).catch(()=>0n);
      if(cost)shares=aim*size/cost/step*step;
    }
    for(let i=0;i<4&&shares;i++){
      const cost=await costOf(shares).catch(()=>0n);
      if(cost&&cost<=fits&&cost>=fits*85n/100n)break;
      shares=(cost?shares*aim/cost:shares/4n)/step*step;
    }
    if(!shares)throw Error("Amount too small, or this basket has no price right now.");
    // Legs can share pools, so only the zap knows the full cost. When an order runs over, it reports what it would have
    // cost: resize from that and ask again.
    let args={...base,shares,maxSpend:underlying.map(()=>v)},result:readonly bigint[]=[];
    for(let i=0;;i++){
      let cost=0n;
      try{
        result=(await pub.simulateContract({account,address:zap,abi:ZAP_ABI,functionName:"zapIn",value:v,args:[args]})).result;
        cost=total(result);if(cost<=fits)break;
      }catch(e){
        const text=JSON.stringify([(e as {cause?:unknown}).cause,(e as Error).message],(_,x)=>typeof x==="bigint"?String(x):x);
        cost=BigInt("0x"+(text.match(/994fecf5[0-9a-f]{64}([0-9a-f]{64})/i)?.[1]??"0"));
        if(!cost&&!/revert/i.test(text))throw e;
        if(!cost)throw Error("The basket can’t fill this size right now. Try a smaller amount.",{cause:e});
      }
      shares=shares*aim/cost/step*step;
      if(i>4||!shares)throw Error("The basket can’t fill this size right now. Try a smaller amount.");
      args={...args,shares};
    }
    if(result.length!==underlying.length)throw Error("Missing route.");
    const maxSpend=result.map(n=>(n*BigInt(10000+bps)+9999n)/10000n);
    const value=maxSpend.reduce((a,b)=>a+b,0n);
    if(value>v||!value)throw Error("Route caps exceed your budget. Reduce slippage or refresh.");
    credits=[{token,min:shares}];
    const payload=encodeFunctionData({abi:ZAP_ABI,functionName:"zapIn",args:[{...args,maxSpend}]});
    return finish({value,data:(buyInit.init+payload.slice(10)) as `0x${string}`},"Buy "+symbol,
      [formatEther(shares)+" "+symbol,"Expected cost · "+fmt(result.reduce((a,b)=>a+b,0n))+" HYPE","Maximum · "+formatEther(value)+" HYPE"]);
  }
  const redeemArgs=[v,account,0n,underlying.map(()=>0n)] as const;
  const {result}=await pub.simulateContract({account,address:token,abi:COMPOSITE,functionName:"redeem",args:redeemArgs});
  const minAssets=result.map(floor);
  if(!minAssets.some(Boolean)||minAssets.length!==underlying.length)throw Error("Empty basket.");
  if(!sell)credits=minAssets.map((min,i)=>({token:assets[i],min}));
  if(!sell)return finish({to:token,value:0n,data:encodeFunctionData({abi:COMPOSITE,functionName:"redeem",args:[v,account,0n,minAssets]})},"Redeem SACK",
    minAssets.map((x,i)=>"Min "+fmt(x)+" "+basket.find(l=>l.a===assets[i].toLowerCase())!.s));
  const sale={...base,shares:v,skipMask:0n,minAssets,minOut:underlying.map(()=>0n)};
  const {result:[,out]}=await pub.simulateContract({account,address:zap,abi:ZAP_ABI,functionName:"zapOut",args:[sale]});
  const minOut=out.map(floor);
  if(!minOut.some(Boolean)||minOut.length!==underlying.length)throw Error("Missing HYPE output.");
  return finish({to:zap,value:0n,data:encodeFunctionData({abi:ZAP_ABI,functionName:"zapOut",args:[{...sale,minOut}]})},"Sell "+symbol,
    ["Expected · "+fmt(out.reduce((a,b)=>a+b,0n))+" HYPE","Minimum · "+fmt(minOut.reduce((a,b)=>a+b,0n))+" HYPE"]);
}
export function atomicCalls(ticket:Ticket){
  const calls=[...(ticket.batch?.calls??[ticket.call])];
  for(const f of ticket.fees??[])calls.push({to:f.token,value:0n,data:encodeFunctionData({abi:feeAbi,functionName:"transfer",args:[treasury,f.amount]})});
  return calls;
}
export async function submit(ticket:Ticket,onPending:(id:string)=>void=()=>{}){
  const {wc,account}=await walletClient();
  checkAccount(account,ticket.account);
  if(ticket.seed||ticket.composite)await checkFactory(pub);else await verifyVenue(pub);
  if(ticket.batch||ticket.fees?.length){
    return sendAtomic(eth()!,account,atomicCalls(ticket),ticket.expires,onPending);
  }
  if(ticket.exit&&await pub.getTransactionCount({address:account,blockTag:"pending"})!==ticket.exit.nonce)throw Error("Another transaction went first. Review again.");
  const args={...ticket.call,account};
  const [gas,price,available]=await Promise.all([pub.estimateGas(args),pub.getGasPrice(),pub.getBalance({address:account})]);
  if(available<ticket.call.value+gas*115n/100n*price)throw Error("Insufficient HYPE after gas. Reduce the amount.");
  const simulation=await pub.call(args);
  if(ticket.approval&&ticket.call.to!==permit&&simulation.data&&simulation.data!=="0x"&&BigInt(simulation.data)!==1n)
    throw Error("The token refused approval. Check any existing allowance.");
  const current=await eth()?.request({method:"eth_accounts"}) as Address[];
  checkAccount(current[0],account);
  if(await wc.getChainId()!==elysium.id)throw Error("Switch your wallet to Elysium and review again.");
  if(Date.now()>=ticket.expires)throw Error("Quote expired. Review again.");
  return wc.sendTransaction({...ticket.call,account,gas:gas*115n/100n,chain:elysium});
}

const transferTopic=toEventSelector("Transfer(address,address,uint256)");
export function checkCredits(account:Address,logs:TransactionReceipt["logs"],credits:Credit[]){
  const owner=account.toLowerCase().slice(2);
  for(const {token,min} of credits){
    if(min===0n)continue;
    let delta=0n;
    for(const l of logs){
      if(l.address.toLowerCase()!==token.toLowerCase()||l.topics[0]!==transferTopic||l.topics.length!==3)continue;
      if(l.topics[2]?.slice(-40).toLowerCase()===owner)delta+=BigInt(l.data);
      if(l.topics[1]?.slice(-40).toLowerCase()===owner)delta-=BigInt(l.data);
    }
    if(delta<min)throw Error("Receipt found but token delivery is unverified. Check the transaction before retrying.");
  }
}

// A speed-up may change the gas and hash, never the reviewed order.
export async function verifySettlement(t:Ticket,r:TransactionReceipt){
  const who=t.account.toLowerCase(),to=t.call.to?.toLowerCase();
  for(const f of t.fees??[]){
    const paid=r.logs.filter(l=>l.address.toLowerCase()===f.token.toLowerCase()&&l.topics[0]===transferTopic&&l.topics[1]?.slice(-40).toLowerCase()===who.slice(2)&&l.topics[2]?.slice(-40).toLowerCase()===treasury.slice(2).toLowerCase());
    if(paid.length!==1||BigInt(paid[0].data)!==f.amount)throw Error("City fee receipt unverified. Check wallet history.");
  }
  if(t.batch){
    // The outer transaction may be submitted by a bundler. Require a successful
    // atomic wallet receipt and an exact net debit from the selected account.
    let net=0n;
    for(const l of r.logs){
      if(l.address.toLowerCase()!==t.batch.token.toLowerCase()||l.topics[0]!==transferTopic||l.topics.length!==3)continue;
      if(l.topics[1]?.slice(-40).toLowerCase()===who.slice(2))net+=BigInt(l.data);
      if(l.topics[2]?.slice(-40).toLowerCase()===who.slice(2))net-=BigInt(l.data);
    }
    if(r.status!=="success"||net!==t.batch.amount)throw Error("Unverified atomic sale. Check wallet history.");
    return;
  }
  if(r.status!=="success")throw Error("Transaction failed.");
  if(!t.fees?.length){
  if(r.status!=="success"||r.from.toLowerCase()!==who||r.to?.toLowerCase()!==to||!to&&!r.contractAddress)
    throw Error("Order reverted or replaced. Check your wallet.");
  const tx=await pub.getTransaction({hash:r.transactionHash});
  if(tx.blockHash!==r.blockHash||tx.value!==t.call.value||tx.input.toLowerCase()!==t.call.data.toLowerCase())
    throw Error("Receipt does not match the reviewed order. Check your wallet before retrying.");
  if(t.nativeFeeCap!=null){
    const log=r.logs.find(l=>l.address.toLowerCase()===r.contractAddress?.toLowerCase()&&l.topics[0]===toEventSelector("PlatformFee(address,uint256,uint256)"));
    if(!log||log.topics[1]?.slice(-40).toLowerCase()!==treasury.slice(2).toLowerCase()||log.data.length!==130)throw Error("Missing fee receipt. Check wallet history.");
    const spent=BigInt(log.data.slice(0,66)),due=BigInt("0x"+log.data.slice(66));
    if(due!==cityFee(spent)||due>t.nativeFeeCap||spent+due>t.call.value)throw Error("Unexpected fee receipt. Check wallet history.");
  }
  if(t.exit&&!r.logs.some(l=>l.address.toLowerCase()===t.exit!.token.toLowerCase()&&l.topics[0]===transferTopic&&l.topics[1]?.slice(-40).toLowerCase()===r.contractAddress?.slice(2).toLowerCase()&&l.topics[2]?.slice(-40).toLowerCase()===treasury.slice(2).toLowerCase()&&BigInt(l.data)===t.exit!.fee))
    throw Error("Missing fee receipt. Check wallet history.");
  if(t.approval){
    const address=t.call.to!;
    if(address===permit){
      const decoded=decodeFunctionData({abi:permitAbi,data:t.call.data});
      if(decoded.functionName!=="approve")throw Error("Unexpected approval request.");
      const [token,spender,required,expiry]=decoded.args;
      const [cap,until]=await pub.readContract({address,abi:permitAbi,functionName:"allowance",args:[t.account,token,spender]});
      if(cap<required||until<expiry)throw Error("Router authorization was not confirmed. Check your allowance.");
    }else{
      const decoded=decodeFunctionData({abi:COMPOSITE,data:t.call.data});
      if(decoded.functionName!=="approve")throw Error("Unexpected approval request.");
      const [spender,required]=decoded.args;
      const cap=await pub.readContract({address,abi:COMPOSITE,functionName:"allowance",args:[t.account,spender]});
      if(cap<required)throw Error("Token approval was not confirmed. Check your allowance.");
    }
  }
  }
  checkCredits(t.account,r.logs,t.credits??[]);
  if(t.launch){
    const events=r.logs.filter(l=>l.address.toLowerCase()===factory&&l.topics[0]===creation);
    const topic=events[0]?.topics[1];
    if(events.length!==1||!topic)throw Error("Creation unverified. Check the factory receipt before retrying.");
    const created=("0x"+topic.slice(-40)) as Address;
    if(!await pub.readContract({address:factory,abi:vaultAbi,functionName:"isComposite",args:[created]}))
      throw Error("Missing factory registration. Check the transaction before retrying.");
    checkCredits(t.account,r.logs,[{token:created,min:999000000000000000n}]);
    return created;
  }
}

