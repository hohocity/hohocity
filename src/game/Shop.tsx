import {useOfficial,Seal} from "./official";
import {Portfolio,saveLaunch} from "./Portfolio";
import {sackWeight} from "../data";
import {useEffect,useMemo,useState,useRef} from "react";
import {treasury} from "../cityFee";
import {Coin,compactUSD} from "./Coin";
import {Catalog} from "./Catalog";
import {type Listing} from "../catalog";
import {parseUnits,type Address,type Hash} from "viem";
import basket from "../basket.json";
import {short,useStore,copy,readSack,type Sack,type Leg} from "../data";

import {canBatch,balance,connect,observeAccount,pub,review,submit,verifySettlement,fmt,explorer,mintCost,SACK_ADDRESS,type Ticket,type Request} from "../wallet";
import {route,six} from "../router";
import {lazy,Suspense} from "react";
import {MarketBook} from "./MarketBook";
import {marketData,type Market} from "../markets";
import {formatUnits} from "viem";
const Candles=lazy(()=>import("./Candles"));
import {hud,live,setHud,useHud,hall,foundExchange} from "./state";
import {sfx} from "./audio";
import {input,resetInput} from "./input";
import {director} from "./director";
import {sled} from "./state";

export function openMarket(stall:string|null=null) {
  if(sled.run||live.cinematic)return;
  input.enabled=false;
  resetInput();
  document.exitPointerLock?.();
  foundExchange();
  setHud({menu:"shop",mapOpen:false,stall,packing:0});
}
function closeShop(){
  setHud({menu:null,stall:null,packing:0});
  input.enabled=!director.on;
}
const imgUrl=(u:string)=>(/^(127\.0\.0\.1|localhost)$/.test(location.hostname)?"https://hohocity.xyz":"")+"/api/img?u="+encodeURIComponent(u);
const usd=(v?:number|null)=>v==null?"—":v.toLocaleString("en-US",{style:"currency",currency:"USD",maximumFractionDigits:v<.1?7:2});
function feeLine(leg:Leg,legs:Leg[],buy:boolean){
  const hops=route(leg.a as Address,false).map(h=>{
    const rate=h.fee===8388608?legs.find(l=>l.a===h.intermediateCurrency)?.feePips:h.fee;
    return rate==null?"—":rate/10000+"%";
  });
  return (buy?hops:hops.reverse()).join(" / ");
}
const montra="https://composites.montramarkets.xyz/c/";
function useRecord(open:boolean){
  const [detail,update]=useState<Sack|null>(null);
  useEffect(()=>{
    if(!open)return;
    let active=true;
    async function refresh(){
      const record=await readSack();
      if(active)update(record);
    }
    void refresh();const id=setInterval(refresh,30000);
    return ()=>{active=false;clearInterval(id)};
  },[open]);
  return detail;
}

function Token({l,active,pick,weight}:{weight:string;l:Leg;active:boolean;pick:()=>void}){
  const [bad,fail]=useState(false);
  const ch=l.change24hPct;
  return <li><button className="sk-row" aria-pressed={active} onClick={pick}>
    <span className="sk-logo">{l.img&&!bad?<img src={imgUrl(l.img)} onError={()=>fail(true)} alt=""/>:l.s[0]}</span>
    <b>{l.s}</b><span className="sk-price">{usd(l.priceUsd)}</span>
    <span className={ch==null?"":ch>=0?"pos":"neg"}>{ch==null?"—":(ch>0?"+":"")+ch.toFixed(1)+"%"}</span>
    <strong>{weight}</strong>
  </button></li>;
}
export function Shop(){
  const open=useHud(s=>s.menu==="shop"),stall=useHud(s=>s.stall),packing=useHud(s=>s.packing);
  const st=useStore(s=>s.state);
  const official=useOfficial(open).token;
  const panel=useRef<HTMLDivElement>(null);
  function jump(selector:string){
    const root=panel.current;
    if(!root||!matchMedia("(max-width:1120px)").matches)return;
    const node=root.querySelector<HTMLElement>(selector);
    if(node)root.scrollTop=Math.max(0,node.offsetTop-49);
  }
  const [ticker,setTicker]=useState(""),[held,setHeld]=useState(false);
  const detail=useRecord(open);
  const [account,setAccount]=useState<Address|null>(null);
  const [checkedWallet,checked]=useState<Address|null>(null);
  const [batchAccount,allowBatch]=useState<Address|null>(null),[combined,combine]=useState(true);
  useEffect(()=>{
    let active=true;
    allowBatch(null);checked(null);
    if(account&&open)void canBatch(account).then(ok=>{if(active){checked(account);if(ok)allowBatch(account)}});
    return ()=>{active=false};
  },[account,open]);
  const [mode, setMode]=useState<Request["mode"]>("SACK"),[side,setSide]=useState<Request["side"]>("Buy");
  const [picked,pickMarket]=useState<Market>();
  // Keep the selected instrument current without changing the order or its route.
  useEffect(()=>{
    if(!open||mode!=="Token"||picked?.kind!=="token")return;
    const address=picked.address,ac=new AbortController();
    const id=setInterval(async()=>{
      try{
        const d=await marketData<{address:string;marketCapUsd?:number;volume24hUsd?:number}>("tokens/"+address,ac.signal);
        if(!ac.signal.aborted&&d.address?.toLowerCase()===address)
          pickMarket(m=>m?.address===address?{...m,cap:d.marketCapUsd,volume:d.volume24hUsd}:m);
      }catch{if(!ac.signal.aborted)pickMarket(m=>m?.address===address?{...m,cap:undefined,volume:undefined}:m)}
    },30000);
    return ()=>{clearInterval(id);ac.abort()};
  },[open,mode,picked?.address,picked?.kind]);
  const [viaBasket,chooseRoute]=useState(false);
  const [sackPool,poolRoute]=useState(false),[poolHistory,showPool]=useState(true);
  const [amt,setAmt]=useState("0.1"),[slip,setSlip]=useState("1");
  const [preset,setPreset]=useState(six.map(l=>String(l.w)));
  const [checking,checkingAsset]=useState(false);
  const [picks,choose]=useState<Listing[]|null>(null);
  const [ratios,setRatios]=useState<string[]>([]),[heldAmounts,writeAmounts]=useState<string[]>([]);
  function select(list:Listing[]|null){
    choose(list);writeAmounts(list?.map(()=>"")??[]);
    const n=list?.length||1;
    setRatios(list?.map((_,i)=>String((Math.floor(10000/n)+(i<10000%n?1:0))/100))??[]);
  }
  const [msg,setMsg]=useState(""),[busy,setBusy]=useState(false),[now,setNow]=useState(Date.now);
  const [funds,setFunds]=useState<{key:string;hype:bigint;token:bigint}|null>(null);
  const [frozen,freeze]=useState<{key:string;units:bigint[]}|null>(null);
  const [quote,save]=useState<{key:string;t:Ticket}|null>(null);
  const [unverified,remember]=useState<{hash:Hash;account:Address}|null>(null);
  const [receipt,record]=useState<{account:Address;hash:Hash;block:string;gas:string;title:string;created?:string}|null>(null);
  const legs=useMemo<Leg[]>(()=>six.map(l=>({...st?.legs.find(a=>a.a.toLowerCase()===l.a&&!a.reward),...l})).sort((a,b)=>b.w-a.w),[st]);
  const focus=legs.find(l=>l.s===stall)??legs[0];
  const sack=detail??(st?.sack?.address.toLowerCase()===SACK_ADDRESS?st.sack:null),value=sack?.value;
  const missing=basket.filter(l=>value?.unpriced?.includes(l.a)).map(l=>l.s).join(", ");
  const [estimate,showEstimate]=useState<{cost:bigint;at:number}|null>(null);
  useEffect(()=>{
    if(!open||mode!=="SACK"||side!=="Buy")return;
    let active=true;
    async function read(){
      try{
        const cost=await mintCost(await pub.getBlockNumber({cacheTime:0}));
        if(active)showEstimate({cost,at:Date.now()});
      }catch{if(active)showEstimate(null)}
    }
    void read();const timer=setInterval(read,45000);
    return ()=>{active=false;clearInterval(timer)};
  },[open,mode,side]);
  const mint=side==="Mint",create=mode==="Create",prepare=mode==="Prepare",seed=create||prepare;
  const fixed=mode==="SACK",custom=create,buy=side==="Buy";
  const market=mode==="Token"?picked:undefined;
  const vault=market?.kind==="composite";
  const token=(fixed?SACK_ADDRESS:market?.address??focus.a) as Address;
  const symbol=fixed?"SACK":market?.symbol??focus.s;
  const digits=market?.digits??18;
  const precision=side==="Sell"?digits:18;
  const reserve=sack?.pool?.reserveHype;
  const poolChart=fixed&&!!sack?.pool&&poolHistory;
  const directSack=fixed&&sackPool&&(buy||side==="Sell");
  const chartMarket:Market=poolChart?{address:SACK_ADDRESS,symbol:"SACK",quote:"HYPE",quoteDecimals:18,kind:"composite",pool:true}:market??{kind:"token",imageUrl:focus.img,cap:focus.mcapUsd,address:focus.a as Address,symbol:focus.s,quote:focus.quote?.s,quoteDecimals:focus.quote?.decimals};
  const [composition,list]=useState<{address:string;legs:{address:string;symbol:string;weightBps?:number}[]}>();
  useEffect(()=>{
    if(!vault||!open)return;
    const ctrl=new AbortController();
    marketData<NonNullable<typeof composition>>("composites/"+token,ctrl.signal).then(d=>{if(d.address===token&&!ctrl.signal.aborted)list(d)}).catch(()=>{});
    return ()=>ctrl.abort();
  },[token,vault,open]);
  const fundKey=account+":"+token;
  const balances=funds?.key===fundKey?funds:null;
  const catalog=create?picks:null;
  const manual=!!catalog&&held;
  const weights=catalog?ratios:preset,allocate=catalog?setRatios:setPreset;
  const rows=catalog?catalog.map(l=>({s:l.symbol,a:l.address})):six;
  const basis=weights.map(s=>Math.round(Number(s)*100)),sum=basis.reduce((a,b)=>a+b,0);
  const bps=Math.round(Number(slip)*100);
  const quantity=/^\d+(\.\d*)?$|^\.\d+$/.test(amt)&&(amt.split(".")[1]?.length??0)<=precision?parseUnits(amt,precision):0n;
  const atomic=!!account&&account===batchAccount;
  const batchFee=side==="Mint"||create&&held;
  const leaving=!atomic&&(side==="Redeem"||side==="Sell"&&(fixed&&!directSack||!!vault&&viaBasket));
  const restricted=!!batchFee&&!!account&&!atomic;
  const key=JSON.stringify([mode,account,atomic,combined,token,directSack,viaBasket,side,amt,bps,weights,ticker,held,catalog?.map(l=>l.address),heldAmounts]);
  const t=quote?.key===key&&quote.t.expires>now?quote.t:null;
  const valid=(!directSack||!!sack?.pool)&&(prepare||manual||quantity>0n||side==="Collect")&&(!custom||manual||sum===10000)&&(!catalog||catalog.length>=2)&&(!manual||heldAmounts.every(x=>Number(x)>0))&&bps>0&&bps<=500&&(!create||ticker.length>=2&&(manual||basis.every(n=>n>0)));
  const [portfolio,showPortfolio]=useState(false);
  function pickListing(m:Market){
          if(busy)return;
          if(m.address===SACK_ADDRESS){pickMarket(undefined);switchTo("SACK");return}
          const original=legs.find(l=>l.a===m.address);
          if(original){pickMarket(undefined);setHud({stall:original.s})}
          else pickMarket(m);
          chooseRoute(m.kind==="composite"&&!m.pool);switchTo("Token");
        
  }
  useEffect(()=>{
    if(open&&!busy&&official&&!official.barred&&new URLSearchParams(location.search).has("official")){
      const u=new URL(location.href);u.searchParams.delete("official");history.replaceState(null,"",u);
      pickListing(official)
    }
  },[open,official]);
  function switchTo(m:Request["mode"],action:Request["side"]="Buy"){
    if(busy)return;
    showPortfolio(false);
    if(panel.current){
      if(matchMedia("(max-width:740px)").matches)requestAnimationFrame(()=>jump(".shop-buy"));
      else panel.current.scrollTop=0;
    }
    if(m!==mode)panel.current?.querySelectorAll("section").forEach(n=>n.scrollTop=0);
    if(m!==mode||!(action==="Sell"||action==="Buy")){poolRoute(false);showPool(false)}
    if(m==="Create"&&mode!==m&&!picks)select([]);
    if(m==="SACK"&&mode!==m)showPool(true);
    setMode(m);setSide(action);setHeld(false);save(null);setMsg("");
    if(side!==action)setAmt(action==="Buy"&&!directSack?"0.1":"");
  }
  useEffect(()=>{
    if(!open)return;
    if(!busy){pickMarket(undefined);chooseRoute(false);poolRoute(false);showPool(!stall)}
    if(!busy){showPortfolio(false);switchTo(stall==="Create"?"Create":stall?"Token":"SACK");requestAnimationFrame(()=>{if(stall)jump(".shop-buy");else if(panel.current)panel.current.scrollTop=0})}
    setNow(Date.now());
    const off=observeAccount(setAccount);
    const id=setInterval(()=>setNow(Date.now()),1000);
    const onKey=(e:KeyboardEvent)=>{
      if(e.key!=="Escape")return;
      e.preventDefault();e.stopImmediatePropagation();
      if(hud().packing)setHud({packing:0});else closeShop();
    };
    addEventListener("keydown",onKey,true);
    return ()=>{off?.();clearInterval(id);removeEventListener("keydown",onKey,true)};
  },[open]);
  useEffect(()=>{
    if(!packing)return;
    const timer=setTimeout(()=>setHud({packing:0}),7600);
    return ()=>clearTimeout(timer);
  },[packing]);
  useEffect(()=>{
    if(!open||!account)return;
    let active=true;
    // Never offer 25–100% of a balance from before the last order.
    setFunds(null);
    const refresh=()=>Promise.all([pub.getBalance({address:account}),token?balance(token,account):0n])
      .then(([hype,token])=>{if(active)setFunds({key:fundKey,hype,token})}).catch(()=>{if(active)setFunds(null)});
    void refresh();const id=setInterval(refresh,15000);
    return ()=>{active=false;clearInterval(id)};
  },[open,account,token,receipt]);
  useEffect(()=>{save(null);freeze(null);setMsg(old=>old.startsWith("Submitted")?old:"")},[key]);
  if(!open)return null;
  if(packing)return <div className="packing"><span>Workshop preview · No transaction</span>
    <button className="btn-line" onClick={()=>setHud({packing:0})}>Back to market</button></div>;
  async function act(){
    if(busy)return;
    setBusy(true);setMsg("");
    let submitted:string|undefined;
    try{
      if(account==null){setAccount(await connect());return}
      if(!valid||restricted)return;
      if(!t){
        setMsg("Checking routes, balances and gas…");
        const ticket=await review({account,atomic,combineApprovals:combined,sackPool:directSack,mode,symbol,market,viaBasket,side,amount:manual?1n:quantity,bps,ticker,held,picks:catalog??undefined,manual:manual?catalog!.map((l,i)=>parseUnits(heldAmounts[i],l.decimals)):undefined,units:frozen?.key===key?frozen.units:undefined,weights:basis});
        if(ticket.units)freeze({key,units:ticket.units});
        save({key,t:ticket});setMsg("");return;
      }
      setMsg(t.batch||t.fees?.length?"Check the complete batch in your wallet.":"Simulating the reviewed order before wallet confirmation…");
      const hash=await submit(t,id=>{submitted=id;setMsg("Submitted · "+id+" · Waiting for receipt")});
      submitted=hash;
      record(null);
      remember({hash,account:t.account});
      save(null);
      setMsg("Submitted · "+hash+" · Waiting for receipt");
      let replaced=false;
      const r=await pub.waitForTransactionReceipt({hash,timeout:120000,onReplaced:x=>{if(x.reason!=="repriced")replaced=true}});
      if(replaced||r.status==="reverted")remember(null);
      else if(hash!==r.transactionHash)remember({hash:r.transactionHash,account:t.account});
      if(replaced)throw Error("Order replaced. Check your wallet.");
      const created=await verifySettlement(t,r);
      if(created)saveLaunch(t.account,created);
      remember(null);
      record({created,account:t.account,hash:r.transactionHash,title:t.action,block:r.blockNumber.toString(),gas:fmt(r.gasUsed*r.effectiveGasPrice)});
      if(!t.approval)freeze(null);
      setMsg(t.approval?"Approved. Review the next step.":"");
      sfx("bell");
      if(t.purchase){
        if(hud().inside)hall(false);
        live.deliveries.push({hash:r.transactionHash,symbol:custom?"Custom split":symbol,account});
        if(hud().menu==="shop")closeShop();
      }
    }catch(e){
      save(null);
      const reason=e as Error & {shortMessage?:string};
      if(/took too long|HTTP request failed|fetch failed/i.test(reason.shortMessage??reason.message))reason.shortMessage="Montra’s network is slow to answer. Try again in a moment.";
      if(submitted)setMsg("Submitted · "+submitted+" · "+(reason.shortMessage??reason.message).split("\n")[0].slice(0,180)+" Check the wallet receipt before retrying.");
      else if((e as {code?:number}).code===4001||/rejected|declined|denied/i.test(reason.shortMessage??reason.message))setMsg("Request declined in wallet. No order submitted.");
      else setMsg(prev=>(prev.startsWith("Submitted")?prev.split(" · Waiting")[0]+" · ":"")+(reason.shortMessage??reason.message).split("\n")[0].slice(0,200));
    }finally{setBusy(false)}
  }
  return <div className="shop" role="dialog" aria-modal="true" aria-labelledby="shop-h" onClick={e=>{if(e.target===e.currentTarget)closeShop()}}>
    <div ref={panel} className={"shop-card terminal wide-market"+(portfolio?" portfolio-open":catalog?" creating":"")} tabIndex={-1}>
      <button className="shop-x" aria-label="Close the market" onClick={closeShop}>×</button>
      <header className="winter-hall">
        <div className="hall-scene" aria-hidden="true"><i/><i/></div>
        <div className="market-brand">
          <svg width="46" height="52" viewBox="0 0 46 52" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.35">
            <path d="M23 2 43 14V38L23 50 3 38V14Z M23 7 38 16V36L23 45 8 36V16Z"/>
            <path d="M23 11 26 22 36 26 26 29 23 40 20 29 10 26 20 22Z" fill="currentColor"/><path d="M15 17 31 35M15 35 31 17"/>
          </svg>
          <div><div className="kicker">MONTRA　/　HO HO CITY</div>
          <h2 id="shop-h"><em>SACK</em> Exchange</h2></div>
        </div>
        <div className="shop-chips main-products">{(["SACK","Token","Create"] as const).map(m=><button key={m} disabled={busy} aria-pressed={!portfolio&&m===mode} onClick={()=>switchTo(m)}>{m==="Create"?<><span aria-hidden="true">★ </span>Create composite</>:m}</button>)}<button disabled={busy} aria-pressed={portfolio} onClick={()=>{showPortfolio(true);save(null);if(panel.current)panel.current.scrollTop=0}}>Portfolio</button></div>
        <a className="winter-link" href="/?sack" target="_blank" rel="noreferrer">$SACK dashboard ↗</a>
      </header>
      {portfolio?<><button className="folio-x" aria-label="Exit portfolio" onClick={()=>showPortfolio(false)}>×</button><Portfolio account={account} onConnect={setAccount} pick={pickListing}/></>:<>
      <nav className="market-nav" aria-label="Exchange sections">
        <button onClick={()=>jump(".shop-book")}>{catalog?"Assets":"Markets"}</button>
        {!catalog&&<button onClick={()=>jump(".market-glass")}>Chart</button>}
        <button onClick={()=>jump(".shop-buy")}>{catalog?"Order":"Trade"}</button>
        <button aria-label="Exit exchange" onClick={closeShop}>×</button>
      </nav>
      <section className="shop-book">
        {catalog?<Catalog checking={checkingAsset} items={catalog} onChange={select} busy={busy}/>:<MarketBook official={official} selected={token} busy={busy} pick={pickListing}>
        <div className="sk-row sk-label"><span>Token</span><span className="sk-price">USD</span><span>24h</span><span title="Current weight">Wt.</span></div>
        <ul>{legs.map(l=><Token key={l.a} weight={sackWeight(sack,l.a)} l={l} active={!market&&focus.a===l.a} pick={()=>{if(!busy){pickMarket(undefined);setHud({stall:l.s});switchTo("Token")}}}/>)}</ul>
        </MarketBook>}
      </section>
      {!catalog&&<section className="market-glass">
        <div className="sk-detail"><Coin token={chartMarket}/><b>{chartMarket.symbol}</b>{official?.address===chartMarket.address&&<Seal/>}
          <span title="Market capitalization">{chartMarket.cap!=null?"MCap "+compactUSD(chartMarket.cap):poolChart?"Direct pool":market?(vault?"Composite":"Token"):fixed?"SACK constituent":"Market Lane"}</span>
          <button title="Copy contract" onClick={()=>copy(chartMarket.address)}>{short(chartMarket.address)} ⧉</button></div>
        {vault&&!market.pool?<div className="no-pool">No pool candles for {symbol}. Check the underlying routes in Review.</div>:
          <Suspense fallback={<p>Loading price history…</p>}><Candles key={chartMarket.address} market={chartMarket}/></Suspense>}
        {vault&&composition?.address===token&&<div className="market-legs">{composition.legs.map(l=><span key={l.address} title={l.address}>{l.symbol} {l.weightBps!=null?l.weightBps/100+"%":"—"}</span>)}</div>}
        {fixed&&<><p>Chart source · SACK weights · {detail?.legs?.length?"Montra · 30s refresh":"Last available"}</p><div className="market-legs">{sack?.pool&&<button aria-pressed={poolChart} onClick={()=>showPool(true)}>SACK pool</button>}{legs.map(l=><button key={l.a} aria-pressed={!poolChart&&focus.a===l.a} onClick={()=>{showPool(false);setHud({stall:l.s})}}>{l.s} {sackWeight(sack,l.a)}</button>)}</div></>}
        {!fixed&&!vault&&<p>{market?.name??focus.s} {market?.volume!=null?"· 24h volume "+usd(market.volume):""}</p>}
      </section>}
      <section className="shop-buy" data-side={side} inert={checking}>
        <div className="desk-head"><b>{create?"New composite":"Place order"}</b><span>Elysium</span></div>
        {account&&<div className="sk-caption">{short(account)}</div>}
        {create&&!held&&<p className="one-click">Create a composite in one click. Fund with HYPE and sign once.</p>}
        {fixed?<><div className="vault-cover">
          <img src="/game/sack.webp" alt=""/><div><b>Santa’s Sack</b>
          <a href={montra+SACK_ADDRESS} target="_blank" rel="noreferrer">#44 · {short(SACK_ADDRESS)} ↗</a>
          <small>{sack?(value?.usd!=null?usd(value.usd)+" / share":"USD pending"):"Reading vault…"}</small></div></div>
          {(sack?.pool||directSack)&&(buy||side==="Sell")&&<>
            <div className="shop-chips"><button disabled={busy} aria-pressed={!directSack} onClick={()=>{if(directSack)setAmt("");poolRoute(false);showPool(false)}}>Via basket</button>
            <button disabled={busy||!sack?.pool} aria-pressed={directSack} onClick={()=>{if(!directSack)setAmt("");poolRoute(true);showPool(true)}}>Direct pool</button></div>
            {directSack&&<small className="depth-note">{!sack?.pool?"Pool unavailable. Switch to Via basket. ":""}Pool reserve {reserve&&/^\d{1,78}$/.test(reserve)?Number(formatUnits(BigInt(reserve),18)).toPrecision(4)+" HYPE":"unavailable"}. Direct orders above 10% estimated price impact are blocked.</small>}
          </>}
          {!sack?.pool&&<small>Basket route only · {missing?"Awaiting prices for "+missing:"No pool listed"}</small>}</>:market?<><strong className="pair">{symbol} / HYPE</strong><button className="contract-id" title="Copy contract" onClick={()=>copy(market.address)}>{market.address} ⧉</button>
          <small>Verify the contract. Buys are tagged publicly.</small>
          {vault&&<><a href={montra+token} target="_blank" rel="noreferrer">View vault on Montra ↗</a>
          <div className="shop-chips"><button disabled={busy||!market.pool} aria-pressed={!viaBasket} onClick={()=>chooseRoute(false)}>Direct pool</button>
          <button disabled={busy} aria-pressed={viaBasket} onClick={()=>chooseRoute(true)}>Via basket</button></div>
          <small>{viaBasket?"Exchange all underlying assets through Montra’s zap.":"Trade shares through the listed liquidity pool."}</small></>}</>:seed?<>{!create&&<strong>Prepare SACK</strong>}
          {create?<><div className="shop-chips"><button disabled={busy} aria-pressed={!catalog} onClick={()=>select(null)}>SACK template</button><button disabled={busy} aria-pressed={!!catalog} onClick={()=>{if(!catalog)select([]);requestAnimationFrame(()=>panel.current?.querySelector(".montra-search")?.scrollIntoView({block:"center"}))}}>Pick tokens</button></div><label className="np-code">Ticker · NP<input placeholder="STAR" aria-label="Ticker suffix" disabled={busy} value={ticker} onChange={e=>setTicker(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g,"").slice(0,6))}/></label>
          <small>{catalog? "":"Set six positive weights. WHYPE and KNTQ are included. "}The factory locks 0.001 of the first share. Discovery depends on Montra pricing.</small></>:<small>Buy all eight original seed amounts, including WHYPE and KNTQ. You receive tokens. Choose SACK → Buy for live shares.</small>}
          <label className="held funding"><input type="checkbox" checked={held} disabled={busy} onChange={e=>setHeld(e.target.checked)}/> {create?"Use held assets instead · may need approvals":"Only buy missing amounts"}</label>
          {(!create||!held)&&(!catalog||catalog.length>=2)&&<small>Experimental · unaudited. Your wallet must support deploying a single-use contract. {create?"It’s listed as creator. You receive the shares.":""}</small>}</>:custom?<small>Choose assets and weights.</small>:<strong className="pair">{symbol} / HYPE</strong>}
        {!custom&&!prepare&&<div className="shop-chips sides">{(["Buy","Sell",...fixed?["Mint","Redeem","Collect"]:[]] as Request["side"][]).map(s=><button key={s} disabled={busy} aria-pressed={side===s} onClick={()=>switchTo(mode,s)}>{s}</button>)}</div>}
        {account&&<small>{balances?fmt(balances.hype)+" HYPE"+(token&&!custom&&!prepare?"  ·  "+formatUnits(balances.token,digits)+" "+symbol:""):"Reading balances…"}</small>}
        {catalog&&catalog.length===0?null:manual?<div className="manual-seed">{catalog!.map((l,i)=><label key={l.address}>{l.symbol} · {short(l.address)}
          <input inputMode="decimal" aria-label={l.symbol+" held units"} value={heldAmounts[i]} placeholder="Token quantity" disabled={busy}
            onChange={e=>{const s=e.target.value;if(/^\d{0,38}(\.\d*)?$/.test(s)&&(s.split(".")[1]?.length??0)<=l.decimals)writeAmounts(heldAmounts.map((v,k)=>k===i?s:v))}}/></label>)}</div>:custom&&<><div className={catalog?"alloc catalog-weights":"alloc"}>{rows.map((l,i)=><label key={l.a} title={l.a}>{l.s}{catalog&&<small>{l.a.slice(-5)}</small>}<input aria-label={l.s+" percent"} inputMode="decimal" value={weights[i]} disabled={busy} onChange={e=>{const v=e.target.value;if(/^\d{0,3}(\.\d{0,2})?$/.test(v)&&Number(v)<=100)allocate(weights.map((w,j)=>j===i?v:w))}}/>%</label>)}</div>
          <div className="shop-quote"><button onClick={()=>catalog?select(catalog):allocate(six.map(l=>String(l.w)))} disabled={busy}>Reset weights</button><b className={sum===10000?"pos":"neg"}>{sum/100}% / 100%</b></div></>}
        {(!catalog||catalog.length>=2)&&side!=="Collect"&&!prepare&&!manual&&<>
          <label className="shop-amt"><span>{create&&held?"Size seed in HYPE":buy?"Spend up to":mint?"Shares to mint":side==="Sell"?"Sell":"Redeem in kind"}</span>
            <input aria-label={(buy?"HYPE":symbol)+" amount"} disabled={busy} inputMode="decimal" value={amt} onChange={e=>{if(/^\d{0,36}(\.\d*)?$/.test(e.target.value)&&(e.target.value.split(".")[1]?.length??0)<=precision)setAmt(e.target.value)}}/><b>{buy?"HYPE":symbol}</b></label>
          <div className="shop-chips">{(buy&&directSack?["0.0001","0.0005","0.001","0.002"]:buy||mint?["0.01","0.1","0.5","1"]:["25","50","75","100"]).map(n=><button key={n} disabled={busy||!buy&&!mint&&!balances} aria-pressed={(buy||mint)&&amt===n} onClick={()=>setAmt(buy||mint?n:formatUnits(balances!.token*BigInt(n)/100n,digits))}>{n}{buy||mint?"":"%"}</button>)}</div>
        </>}
        <>
          {(!catalog||catalog.length>=2)&&side!=="Collect"&&!manual&&<label className="shop-quote">Slippage per route
            <select disabled={busy} value={slip} onChange={e=>setSlip(e.target.value)}>{["0.25","0.5","1","2","3"].map(n=><option key={n} value={n}>{n}%</option>)}</select></label>}
          {!t&&side!=="Collect"&&<details className="pool-status fee-info">
            <summary>Exchange cut · 1%</summary>
            <small>{batchFee||side==="Redeem"||leaving||side==="Sell"&&(fixed&&!directSack||vault&&viaBasket)?"Mint fees come from shares received. Held launches require 1% extra of each asset. Sales and redemptions include the fee in the amount entered. No separate fee payment.":"Included in the total. HYPE buys pay on actual spend. Pool sales pay in the token sold. Gas, approvals and rewards are excluded."}</small>
            <button disabled={busy} onClick={()=>copy(treasury)}>Recipient · {short(treasury)} ⧉</button>
          </details>}
          {!t&&batchFee&&<small role="status">{restricted?checkedWallet!==account?"Checking wallet capabilities…":"An atomic-capable Elysium wallet is required. "+(create?"Use HYPE instead to launch.":"Use Buy to mint with HYPE."):"Requires an atomic wallet for settlement."}</small>}
          {!t&&fixed&&mint&&<small>Mint with all eight assets, including WHYPE and KNTQ. Each missing allowance needs its own wallet confirmation.</small>}
          {!t&&fixed&&!mint&&!buy&&side!=="Collect"&&<small>Collect rewards before exiting to include pending rewards. Redeem returns the underlying assets.</small>}
          {!t&&fixed&&buy&&!directSack&&estimate&&now-estimate.at<55000&&<small>Est. {fmt(estimate.cost+estimate.cost/100n)} HYPE per SACK including city fee, before gas.</small>}
          {side==="Sell"&&batchAccount&&account===batchAccount&&<label className="held"><input type="checkbox" disabled={busy} checked={combined} onChange={e=>combine(e.target.checked)}/>Batch approvals and sale in one wallet request</label>}
          {!t&&leaving?<small>Two confirmations: approve your shares, then {side==="Sell"?"sell":"redeem"}. A one-time contract settles it and leaves nothing behind.</small>:!t&&side==="Sell"&&(!atomic||!combined)&&<small>First sale may need token and Permit2 approvals. Review each step separately.</small>}
          {frozen&&<button className="held" disabled={busy} onClick={()=>{freeze(null);save(null)}}>Seed quantities fixed · Recalculate</button>}
          {t&&<div className="order-slip">
            {t.brief?.map((s,i)=><div key={i}>{s.replace(/0x[a-f0-9]{40}/gi,a=>short(a))}</div>)}
            {!t.approval&&t.fills?.map(f=>{
              const l=legs.find(l=>l.a===f.token)!;
              return <div key={f.token}>Minimum {fmt(f.min)} {buy?l.s:"HYPE"} · Impact {f.impact===null?"—":f.impact.toFixed(2)+"%"}</div>
            })}
            {t.cut&&<div className="cut-line"><span>Exchange cut · 1%</span><b>{t.cut}</b></div>}
            <details className="trade-details" key={key}><summary>Details</summary>
            {t.nativeFeeCap!=null&&<small>One-time contract · Unspent HYPE returns to your wallet.</small>}
            {t.purchase&&!market&&<small>Tagged as a village purchase on-chain. Confirmed orders contribute to 12 shared building sites.</small>}
            {t.summary.map(s=><div key={s}>{s}</div>)}
            {t.fills?.map(f=>{
              const l=legs.find(l=>l.a===f.token)!;
              return <div key={f.token}><b>{fmt(f.input)} {buy?"HYPE":l.s} → {fmt(f.out)} {buy?l.s:"HYPE"}</b><br/>Min {fmt(f.min)} · Impact {f.impact===null?"—":f.impact.toFixed(2)+"%"}<br/>Pool fees by hop · {feeLine(l,legs,buy)}</div>
            })}
            </details>
            <div>{t.batch||t.fees?.length?"Gas estimated by wallet":"Est. gas "+fmt(t.gas)+" HYPE"} · {Math.ceil((t.expires-now)/1000)}s</div>
            {!!t.call.value&&<div>Maximum incl. fee · {fmt(t.call.value)} HYPE + gas</div>}
            {t.fills&&<small>Fees included. Impact compares with a 0.1% test size. Shared routes can move during execution.</small>}
          </div>}
          <button className="btn-foil wide" disabled={busy||restricted||!!unverified&&unverified.account.toLowerCase()===account?.toLowerCase()||!!account&&!valid||!!catalog&&!valid} onClick={act}>{restricted?checkedWallet!==account?"Checking wallet…":"Atomic wallet required":checking?"Checking asset…":busy?"Checking…":catalog&&catalog.length<2?"Choose "+(2-catalog.length)+(catalog.length?" more token":" tokens"):!account?"Connect wallet":t?t.action+" · Confirm":"Review "+(create?"creation":prepare?"seed":custom?"split":side.toLowerCase())}</button>
        </>
        {fixed&&<details className="pool-status" aria-label="SACK tools"><summary>SACK tools</summary><div className="desk-links"><button disabled={busy} onClick={()=>switchTo("Prepare")}>Prepare SACK</button><button disabled={busy} onClick={()=>{sfx("factory");setHud({packing:performance.now()})}}>Watch packing</button><a href={montra+SACK_ADDRESS+"#c-pool"} target="_blank" rel="noreferrer">Pool ↗</a></div></details>}
        {msg&&<p className="shop-msg" role="status">{msg}</p>}
        {unverified&&unverified.account.toLowerCase()===account?.toLowerCase()&&<div className="order-slip">
          <strong>Submitted · confirmation pending</strong><br/>
          <button onClick={()=>copy(unverified.hash)}>Copy {short(unverified.hash)}</button> · <a href={explorer(unverified.hash)??"/?tx="+unverified.hash} target="_blank" rel="noreferrer">Check receipt ↗</a>
          {!busy&&<button onClick={()=>remember(null)}>I checked my wallet · dismiss</button>}
        </div>}
        {receipt&&receipt.account.toLowerCase()===account?.toLowerCase()&&<div className="order-slip"><strong>Confirmed · {receipt.title}</strong><br/>Block {receipt.block} · {receipt.gas} HYPE gas<br/>
          {receipt.created&&<div><a href={montra+receipt.created} target="_blank" rel="noreferrer">Open new composite on Montra ↗</a></div>}
          <button onClick={()=>copy(receipt.hash)}>Copy {short(receipt.hash)}</button> · <a href={explorer(receipt.hash)??"/?tx="+receipt.hash} target="_blank" rel="noreferrer">View receipt ↗</a></div>}
      </section></>}
    </div>
  </div>;
}
