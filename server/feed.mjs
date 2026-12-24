// HO HO HOLD: the North Pole live feed (FADE VPS, pm2 `northpole-feed`, 127.0.0.1:8796).
// Every event here is real: burns and reward drops from chain logs, buys/sells from Montra's trade history,
// SACK mints/redeems/harvests from the composites API, MONTRA buyback burns from the burner's own transfers.
// Served: /api/np/state, /api/np/events?after=, /api/np/replay, /api/np/boards, /api/np/stream (SSE).
import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";

const DIR = process.env.NP_DIR ?? "/opt/northpole";
const PORT = +(process.env.NP_PORT ?? 8796);
const RPC = "https://rpc.montramarkets.xyz", API = "https://api.montramarkets.xyz";
const TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const R_DIST = "0x2f9d298d7bc8bf02911f5ac1b8878e4549b3bcd101c0cc4e9d35dc47f1981d77"; // RewardsDistributed(uint256,uint256,uint64)
const R_CLAIM = "0xfc30cddea38e2bf4d6ea7d3f9ed3b6ad7f176419f4963bd81318067a4aee73fe"; // RewardsClaimed(address,uint256)
const ZERO = "0x0000000000000000000000000000000000000000", DEAD = "0x000000000000000000000000000000000000dead";
const MONTRA = "0x063f7cc5339f92a5fd7baf3d22233044fda1f327";
const BURNER = "0x2b3220ac1a644dc74a5725dd1ea0f5116e617c45"; // Montra buyback lane: buys MONTRA and burns it
const BOTS = new Set(["0xd679c6d3946887a88a43787a9a957b96dc1598e6", "0x458657cde163dc8f6a633a6efd443a2aa4714b51", "0xe2e105d3f7209a9da11f83ccf3e7398a753823f1"]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString().slice(5, 19), ...a);
const pad32 = (a) => "0x" + a.slice(2).padStart(64, "0");

// ------------------------------------------------------------------ config (basket from recipe.json, SACK address once created)
// Separate listing from the keeper's opt-in settings.
const CFG_PATH = fs.existsSync(DIR+"/feed-config.json")?DIR+"/feed-config.json":DIR+"/config.json";
let cfg = JSON.parse(fs.readFileSync(CFG_PATH, "utf8"));
fs.watchFile(CFG_PATH, { interval: 5000 }, () => { try { cfg = JSON.parse(fs.readFileSync(CFG_PATH, "utf8")); log("config reloaded, sack", cfg.sack); } catch {} });
const basket = () => cfg.legs.filter((l) => !l.reward);
const bySym = () => Object.fromEntries(cfg.legs.map((l) => [l.a, l]));

// ------------------------------------------------------------------ rpc + api
async function rpc(method, params) {
  for (let i = 0; i < 10; i++) {
    try {
      const r = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: AbortSignal.timeout(30000) });
      const ra = Number(r.headers.get("retry-after") ?? 0) * 1000;
      const j = await r.json().catch(() => null);
      if (j && !j.error) return j.result;
      if (j?.error && /10000 results|smaller range/i.test(j.error.message)) throw Object.assign(new Error("toomany"), { toomany: true });
      await sleep(Math.max(ra, 800 * (i + 1)));
    } catch (e) { if (e.toomany) throw e; await sleep(800 * (i + 1)); }
  }
  throw new Error("rpc failed " + method);
}
async function getLogs(f, a, b) {
  try { return await rpc("eth_getLogs", [{ ...f, fromBlock: "0x" + a.toString(16), toBlock: "0x" + b.toString(16) }]); }
  catch (e) { if (!e.toomany || a >= b) throw e; const m = (a + b) >> 1; return [...(await getLogs(f, a, m)), ...(await getLogs(f, m + 1, b))]; }
}
async function api(p, tries = 3) {
  for (let i = 0; i < tries; i++) {
    try { const r = await fetch(API + p, { signal: AbortSignal.timeout(20000) }); if (r.status === 429) { await sleep(1000 * (+r.headers.get("retry-after") || 2)); continue; } if (r.ok) return await r.json(); } catch {}
    await sleep(600 * (i + 1));
  }
  return null;
}

// ------------------------------------------------------------------ store
const db = new DatabaseSync(DIR + "/np.db");
db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
CREATE TABLE IF NOT EXISTS ev(id INTEGER PRIMARY KEY AUTOINCREMENT, k TEXT UNIQUE, t INTEGER, kind TEXT, tok TEXT, sym TEXT, wallet TEXT, usd REAL, amt REAL, tx TEXT, x TEXT);
CREATE INDEX IF NOT EXISTS ev_t ON ev(t); CREATE INDEX IF NOT EXISTS ev_kind ON ev(kind, t);
CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY, v TEXT);`);
const kvGet = (k, d = null) => { const r = db.prepare("SELECT v FROM kv WHERE k=?").get(k); return r ? JSON.parse(r.v) : d; };
const kvSet = (k, v) => db.prepare("INSERT INTO kv(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").run(k, JSON.stringify(v));
const ins = db.prepare("INSERT OR IGNORE INTO ev(k,t,kind,tok,sym,wallet,usd,amt,tx,x) VALUES(?,?,?,?,?,?,?,?,?,?)");
const clients = new Set();
// Cosmetic attribution only. Count one successful tagged router transaction
// once, even when the indexer reports six tokens, multiple hops or a zap.
const BUILDS="village:builds";
const ROUTER="0xa13f7611115752deb2b13813bdde16a5073e4b45", ZAP="0x8d92c4691a737840c7555fc00fbbb84df5190490";
const candidates=new Map();
async function verifyBuilds(){
  for(const [hash,at] of [...candidates].slice(0,10)){
    if(Date.now()-at>180000){candidates.delete(hash);continue}
    const tx=await rpc("eth_getTransactionByHash",[hash]);
    if(!tx?.blockHash)continue;
    const to=tx.to?.toLowerCase(), buyer=tx.from?.toLowerCase();
    if((to!==ROUTER&&to!==ZAP)||!tx.input?.endsWith("484f484f484f4c44")||BigInt(tx.value)<=0n){
      candidates.delete(hash);continue;
    }
    const r=await rpc("eth_getTransactionReceipt",[hash]);
    if(!r)continue;
    candidates.delete(hash);
    if(r.status!=="0x1"||r.blockHash!==tx.blockHash||!buyer)continue;
    const eligible=to===ZAP?[cfg.sack?.toLowerCase()]:basket().map(l=>l.a);
    if(!r.logs.some(l=>eligible.includes(l.address.toLowerCase())&&l.topics[0]===TRANSFER&&
       l.topics[2]?.toLowerCase()===pad32(buyer)&&BigInt(l.data)>0n))continue;
    const builds=kvGet(BUILDS,[]);
    if(!builds.includes(hash))kvSet(BUILDS,[...builds,hash].slice(-96));
  }
}
let backfilling = true;
function emit(e) {
  if(!/^0x[0-9a-f]{64}$/i.test(e.tx))return;
  if(!Number.isSafeInteger(e.t)||e.t<=0||e.t>Date.now()+2000)return;
  if(["buy","mint"].includes(e.kind)&&Date.now()-e.t<120000&&/^0x[0-9a-f]{64}$/i.test(e.tx)&&!kvGet(BUILDS,[]).includes(e.tx))
    candidates.set(e.tx,e.t);
  const r = ins.run(e.k, e.t, e.kind, e.tok ?? null, e.sym ?? null, e.wallet ?? null, e.usd ?? null, e.amt ?? null, e.tx ?? null, e.x ? JSON.stringify(e.x) : null);
  if (!r.changes) return;
  // Resolve the UTC record against the shared ledger, including earlier sessions.
  if (e.kind === "buy" && e.usd >= 10) {
    const midnight = Math.floor(e.t / 864e5) * 864e5;
    const tokens = basket().map(l => l.a);
    const record = db.prepare("SELECT id FROM ev WHERE kind='buy' AND t>=? AND t<? AND tok IN (" + tokens.map(()=>"?").join(",") + ") ORDER BY usd DESC,t,id LIMIT 1").get(midnight,midnight+864e5,...tokens);
    e.x = {...e.x, dailyRecord: Number(record?.id) === Number(r.lastInsertRowid)};
    db.prepare("UPDATE ev SET x=? WHERE id=?").run(JSON.stringify(e.x),r.lastInsertRowid);
  }
  const row = { id: Number(r.lastInsertRowid), ...e, k: undefined };
  if (!backfilling && e.t >= Date.now()-45000 && e.t<=Date.now()+2000 && inBasket(e) && (e.kind !== "buy" || e.usd >= 10)) for (const c of clients) c.write(`event: ev\ndata: ${JSON.stringify(row)}\n\n`);
}
setInterval(() => db.prepare("DELETE FROM ev WHERE t < ?").run(Date.now() - 14 * 864e5), 3600e3);

// ------------------------------------------------------------------ basket stats (every 60 s)
let stats = {}, buyback = null, sack = null, sackHolders = [], hypeUsd = 0;
async function refreshStats() {
  for (const l of cfg.legs) {
    const t = await api(`/api/tokens/${l.a}`);
    if (t) stats[l.a] = { s: t.symbol, priceUsd: t.priceUsd, mcapUsd: t.marketCapUsd, vol24hUsd: t.volume24hUsd, holders: t.holders, change24hPct: t.change24hPct,
      feePips: t.totalFeePips, recipientKind: t.recipientKind, quote: t.quote ? { s: t.quote.symbol, usd: t.quote.usd, decimals: t.quote.decimals ?? 18, a: t.quote.address } : null,
      img: t.imageUrl, poolId: t.poolId, burned: t.burned, supply: t.supply };
    await sleep(120);
  }
  const bb = await api("/api/buyback");
  if (bb?.hype?.usd) hypeUsd = bb.hype.usd;
  if (bb) buyback = { status: bb.status, totals: bb.totals ?? null, treasury: bb.treasury ?? null, montraUsd: bb.token?.priceUsd ?? null };
  if (!cfg.sack || sack?.address?.toLowerCase()!==cfg.sack.toLowerCase()) {
    sack=null;sackHolders=[];
  }
  if (cfg.sack) {
    const c = await api(`/api/composites/${cfg.sack}`);
    if (c?.address?.toLowerCase()===cfg.sack.toLowerCase() && c.symbol===cfg.symbol) sack = { address: c.address, symbol: c.symbol, name: c.name, supply: c.supply, holders: c.holders, value: c.value, pool: c.pool, rewardsInside: c.rewardsInside,
      heldUsd: c.heldUsd, legs: c.legs, claimMask: c.claimMask, stranded: c.stranded, totals: c.totals, createdAt: c.createdAt };
    const h = await api(`/api/composites/${cfg.sack}/holders?limit=100`);
    if (h) {
      const list = (h.holders ?? []).filter((x) => !x.label || x.label === "creator");
      // The top 100 can change rank without anyone buying. Never timestamp a rank change as a new holder.
      sackHolders = list;
    }
  }
}
const usdOf = (amount, decimals, usd) => { try { return (Number(BigInt(amount)) / 10 ** decimals) * (usd ?? 0); } catch { return 0; } };

// ------------------------------------------------------------------ buys and sells from Montra's trade history (every 8 s)
let tradesAt=0,logsAt=0,sackAt=0;
const receipts=new Map();
async function confirmed(hash,block){
  if(!/^0x[a-f0-9]{64}$/i.test(hash))return null;
  const key=hash.toLowerCase();
  let r=receipts.get(key);
  if(!r){
    r=await rpc("eth_getTransactionReceipt",[key]);
    if(!r)return null;
    if(receipts.size>=256)receipts.delete(receipts.keys().next().value);
    receipts.set(key,r);
  }
  return r.status==="0x1"&&r.transactionHash?.toLowerCase()===key&&
    Number(r.blockNumber)===Number(block)?r:null;
}
const shareEvent=r=>r.logs.some(l=>l.address.toLowerCase()===cfg.sack&&l.topics[0]===TRANSFER);
async function pullTrades(full) {
  let good=0;
  const since = Date.now() - 864e5;
  for (const l of basket()) {
    const st = stats[l.a]; if (!st?.quote) continue;
    const last = kvGet("trade:" + l.a, 0);
    let before = "", top = last, retry=false;
    for (let page = 0; page < (full ? 15 : 2); page++) {
      const r = await api(`/api/tokens/${l.a}/trades?limit=100${before ? `&before=${before}` : ""}`);
      if(!page && Array.isArray(r?.trades))good++;
      const tr = r?.trades ?? []; if (!tr.length) break;
      let stop = false;
      for (const x of tr) {
        if (!Number.isSafeInteger(x.t) || x.t>Date.now()+2000 || !Number.isSafeInteger(x.id))continue;
        if (x.t < since || x.id<=last) { stop=true; continue; }
        top = Math.max(top, x.id);
        const sender = (x.sender ?? "").toLowerCase();
        const w = (x.trader ?? sender).toLowerCase();
        if (!w || w===ZERO || w===BURNER || w===ZAP || x.passThrough || typeof x.isBuy!=="boolean" || BOTS.has(sender) || BOTS.has(w)) continue;
        const usd = usdOf(x.quoteAmount, st.quote.decimals, st.quote.usd);
        if (!Number.isFinite(usd))continue;
        if(usd<5){
          if(x.isBuy&&Date.now()-x.t<120000&&/^0x[0-9a-f]{64}$/i.test(x.txHash))candidates.set(x.txHash,x.t);
          continue;
        }
        if(!/^\d+$/.test(x.tokenAmount)||BigInt(x.tokenAmount)<=0n)continue;
        if(Date.now()-x.t<45000){
          const receipt=await confirmed(x.txHash,x.block);
          if(!receipt){retry=true;continue}
          if(shareEvent(receipt)||receipt.to?.toLowerCase()===ZAP)continue;
          if(x.isBuy&&!receipt.logs.some(o=>o.address.toLowerCase()===l.a&&
            o.topics[0]===TRANSFER&&o.topics[2]?.toLowerCase()===pad32(w)&&BigInt(o.data)>0n))continue;
        }
        const amt = Number(BigInt(x.tokenAmount)) / 1e18;
        emit({ k: "tr:" + x.id, t: x.t, kind: x.isBuy ? "buy" : "sell", tok: l.a, sym: l.s, wallet: w, usd, amt, tx: x.txHash });
      }
      if (stop) break;
      before = tr[tr.length - 1].id;
    }
    if(!retry)kvSet("trade:" + l.a, top);else good--;
    await sleep(80);
  }
  if(good===basket().length)tradesAt=Date.now();
}

// ------------------------------------------------------------------ burns + reward drops + SACK claims from chain logs (every 5 s)
async function pullLogs() {
  const head = parseInt(await rpc("eth_blockNumber", []), 16)-2;
  let from = kvGet("block", null);
  if (from == null) from = head - 600000; // ~24 h at ~0.15 s blocks
  if (from >= head) return;
  const addrs = cfg.legs.filter((l) => !l.reward).map((l) => l.a);
  for (let a = from + 1; a <= head; a += 9000) {
    const b = Math.min(head, a + 8999);
    const burns = await getLogs({ address: addrs, topics: [TRANSFER, null, [pad32(DEAD), pad32(ZERO)]] }, a, b);
    const rew = await getLogs({ address: addrs, topics: [[R_DIST, R_CLAIM]] }, a, b);
    const times=new Map();
    for (const g of [...burns, ...rew]) {
      const tok = g.address.toLowerCase(), leg = bySym()[tok], st = stats[tok];
      if(!leg||g.removed)continue;
      if (!g.blockTimestamp && !times.has(g.blockHash)) {
        const block=await rpc("eth_getBlockByHash",[g.blockHash,false]);
        times.set(g.blockHash,block?.timestamp);
      }
      const t = Number(g.blockTimestamp || times.get(g.blockHash))*1000;
      if(!Number.isSafeInteger(t) || t<=0 || t>Date.now()+2000)throw Error("Invalid block timestamp");
      const k = g.transactionHash + ":" + parseInt(g.logIndex, 16);
      if (g.topics[0] === TRANSFER) {
        const fromA = "0x" + g.topics[1].slice(26);
        if(fromA===ZERO||fromA===DEAD||BigInt(g.data)<=0n||
          ![pad32(DEAD),pad32(ZERO)].includes(g.topics[2]?.toLowerCase()))continue; // a mint, not a burn
        const amt = Number(BigInt(g.data)) / 1e18;
        const usd = amt * (st?.priceUsd ?? 0);
        const kind = tok === MONTRA && fromA === BURNER ? "buyback" : "burn";
        emit({ k, t, kind, tok, sym: leg?.s, wallet: fromA, usd, amt, tx: g.transactionHash });
      } else if (g.topics[0] === R_DIST) {
        const raw = "0x" + g.data.slice(2, 66);
        const q = st?.quote; // rewards are paid in the launch's quote (HYPE / KNTQ / MONTRA)
        const qUsd = q?.usd ?? 0, amt = Number(BigInt(raw)) / 1e18;
        emit({ k, t, kind: "reward", tok, sym: leg?.s, usd: amt * qUsd, amt, tx: g.transactionHash, x: { in: q?.s ?? "HYPE" } });
      } else if (g.topics[0] === R_CLAIM) {
        const who = "0x" + g.topics[1].slice(26);
        if (!cfg.sack || who !== cfg.sack.toLowerCase()) continue; // only SACK's own harvests are scenes
        const amt = Number(BigInt(g.data)) / 1e18, q = st?.quote;
        emit({ k, t, kind: "harvest_leg", tok, sym: leg?.s, usd: amt * (q?.usd ?? 0), amt, tx: g.transactionHash, x: { in: q?.s ?? "HYPE" } });
      }
    }
    kvSet("block", b);
    if(b===head)logsAt=Date.now();
  }
}

// ------------------------------------------------------------------ SACK activity from the composites API (every 10 s)
async function pullSack() {
  if (!cfg.sack) return;
  const r = await api(`/api/composites/${cfg.sack}/activity?limit=50`);
  if(!Array.isArray(r?.activity))return;
  const map={create:"create",mint:"mint",buy:"mint",redeem:"redeem",sell:"redeem",harvest:"harvest",pool_buy:"pool_buy",pool_sell:"pool_sell",add:"lp_add",remove:"lp_remove"};
  const transactions=new Map();
  for(const row of r.activity){
    if(row.composite?.toLowerCase()!==cfg.sack||!Object.hasOwn(map,row.kind)||
       !/^0x[a-f0-9]{64}$/i.test(row.txHash)||!Number.isSafeInteger(row.t)||!row.id)continue;
    const key=row.txHash.toLowerCase();
    if(!transactions.has(key))transactions.set(key,[]);
    transactions.get(key).push(row);
  }
  for(const [tx,rows] of transactions){
    const has=kind=>rows.some(row=>row.kind===kind);
    const arb=((has("mint")||has("buy"))&&has("pool_sell"))||(has("pool_buy")&&(has("redeem")||has("sell")));
    const raw=["create","sell","buy","redeem","mint","pool_buy","pool_sell","harvest","add","remove"].find(has);
    const a=rows.find(row=>row.kind===raw);
    if(!a||a.t>Date.now()+2000||!/^\d+$/.test(a.shares??"0"))continue;
    const kind=arb?"arb":map[raw];
    if(Date.now()-a.t<45000){
      const receipt=await confirmed(tx,a.block);
      if(!receipt)continue;
      const logs=receipt.logs.filter(l=>l.address.toLowerCase()===cfg.sack);
      if(!logs.length)continue;
      if(kind==="mint"||kind==="redeem"){
        const side=kind==="mint"?1:2;
        if(!logs.some(l=>l.topics[0]===TRANSFER&&l.topics[side]===pad32(ZERO)&&BigInt(l.data)===BigInt(a.shares)&&BigInt(l.data)>0n))continue;
      }
    }
    const amt=Number(BigInt(a.shares??"0"))/1e18;
    const usd=a.hype&&hypeUsd?Number(a.hype)/1e18*hypeUsd:sack?.value?.trusted?amt*sack.value.usd:null;
    emit({k:arb?"arb:"+tx:"cmp:"+a.id,t:a.t,kind,sym:cfg.symbol,wallet:a.account??a.to??null,
      usd,amt,tx,x:{raw,via:["buy","sell"].includes(raw)?"zap":null}});
  }
  sackAt=Date.now();
}

// ------------------------------------------------------------------ loops
async function loop(fn, ms, name) { for (;;) { try { await fn(); } catch (e) { log(name, "error", e.message); } await sleep(ms); } }
(async () => {
  await refreshStats().catch((e) => log("stats", e.message));
  log("stats ready:", Object.keys(stats).length, "tokens");
  // Catch up on logs independently so a long backfill cannot stall trade detection.
  loop(pullLogs, 5e3, "logs");
  await pullTrades(true).catch((e) => log("trades backfill", e.message));
  await pullSack().catch(() => {});
  backfilling = false;
  log("backfill done:", db.prepare("SELECT COUNT(*) c FROM ev").get().c, "events");
  loop(verifyBuilds,3500,"builds");
  loop(refreshStats, 60e3, "stats");
  loop(() => pullTrades(false), 8e3, "trades");
  loop(pullSack, 10e3, "sack");
})();

// ------------------------------------------------------------------ http
const rows = (sql, ...p) => db.prepare(sql).all(...p).map((r) => ({ ...r, x: r.x ? JSON.parse(r.x) : null, k: undefined }));
function state() {
  const now = Date.now();
  const legs = cfg.legs.map((l) => ({ s: l.s, a: l.a, w: l.w, claim: l.claim, reward: !!l.reward, units: l.units, decimals: l.decimals, ...(stats[l.a] ?? {}) }));
  const vol24 = legs.filter((l) => !l.reward).reduce((x, l) => x + (l.vol24hUsd ?? 0), 0);
  const burnsHour = db.prepare("SELECT COUNT(*) c, COALESCE(SUM(usd),0) u FROM ev WHERE kind IN ('burn','buyback') AND t > ?").get(now - 3600e3);
  const rewards24 = db.prepare("SELECT COALESCE(SUM(usd),0) u, COUNT(*) c FROM ev WHERE kind='reward' AND t > ?").get(now - 864e5);
  // the basket's own value per "recipe share" (what one first-share holds, at live prices) until SACK exists
  const t1h = db.prepare("SELECT COUNT(DISTINCT wallet) w, SUM(kind='buy') b, SUM(kind='sell') s FROM ev WHERE kind IN ('buy','sell') AND t > ?").get(now - 3600e3);
  const recipeUsd = legs.reduce((x, l) => x + (Number(l.units) / 10 ** (l.decimals ?? 18)) * (l.priceUsd ?? 0), 0);
  return { at: now, builds:kvGet(BUILDS,[]), name: cfg.name, symbol: cfg.symbol, sack, sackHolders: sackHolders.slice(0, 50), legs, buyback,
    ambient: { traders1h: t1h.w, buys1h: t1h.b ?? 0, sells1h: t1h.s ?? 0, vol24Usd: vol24, burnsLastHour: burnsHour.c, burnsLastHourUsd: burnsHour.u, rewards24Usd: rewards24.u, rewards24Count: rewards24.c, recipeUsd },
    counts: db.prepare("SELECT kind, COUNT(*) c FROM ev WHERE t > ? GROUP BY kind").all(now - 864e5) };
}
function boards() {
  const since = Date.now() - 7 * 864e5;
  const toks = cfg.legs.map((l) => `'${l.a}'`).join(",");
  const top = (kind) => db.prepare(`SELECT wallet, SUM(usd) usd, COUNT(*) n, MAX(t) last FROM ev WHERE kind IN (${kind}) AND t > ? AND wallet IS NOT NULL AND (tok IS NULL OR tok IN (${toks})) GROUP BY wallet ORDER BY usd DESC LIMIT 15`).all(since);
  return { since, burners: top("'burn','buyback'"), buyers: top("'buy','pool_buy','mint'"), dumpers: top("'sell','pool_sell'"), holders: sackHolders.slice(0, 15) };
}
/** events of tokens that left the basket stay in the database but are not shown */
const inBasket = (e) => !e.tok || cfg.legs.some((l) => l.a === e.tok);
const cache = new Map();
function cached(key, ms, fn) { const c = cache.get(key); if (c && Date.now() - c.t < ms) return c.v; const v = fn(); cache.set(key, { t: Date.now(), v }); return v; }
const ORIGINS = [/^https:\/\/([a-z0-9-]+\.)?northpole-[a-z0-9]+\.pages\.dev$/, /^https:\/\/([a-z0-9-]+\.)?hohohold\.pages\.dev$/, /^https:\/\/([a-z0-9]+\.)?northpole\.pages\.dev$/, /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/, /sslip\.io$/];
function send(req, res, code, body, maxAge = 2) {
  const o = req.headers.origin ?? "";
  const h = { "content-type": "application/json", "cache-control": `public, max-age=${maxAge}` };
  if (ORIGINS.some((r) => r.test(o))) { h["access-control-allow-origin"] = o; h["vary"] = "origin"; }
  res.writeHead(code, h); res.end(JSON.stringify(body));
}
createServer((req, res) => {
  const u = new URL(req.url, "http://x"); const p = u.pathname.replace(/^\/api\/np/, "");
  try {
    if (p === "/state") return send(req, res, 200, cached("state", 3000, state), 3);
    if (p === "/events") { const after = +(u.searchParams.get("after") ?? 0) || 0; return send(req, res, 200, { tradesAt,logsAt,sackAt, events: rows("SELECT * FROM ev WHERE id > ? AND t >= ? ORDER BY t DESC,id DESC LIMIT 200", after,Date.now()-45000).filter(inBasket).slice(0, 100).reverse() },0); }
    if (p === "/replay") return send(req, res, 200, cached("replay", 30e3, () => ({ events: rows("SELECT * FROM ev WHERE t > ? AND ((kind='buy' AND usd>=10) OR (kind='sell' AND usd>=250) OR kind NOT IN ('buy','sell','pool_buy')) ORDER BY t DESC LIMIT 600", Date.now() - 864e5).filter(inBasket).slice(0, 400).reverse() })), 30);
    if (p === "/boards") return send(req, res, 200, cached("boards", 20e3, boards), 20);
    if (p === "/wallet") {
      const w = (u.searchParams.get("w") ?? "").toLowerCase(); if (!/^0x[0-9a-f]{40}$/.test(w)) return send(req, res, 400, { error: "bad address" });
      return send(req, res, 200, { events: rows("SELECT * FROM ev WHERE wallet=? ORDER BY t DESC LIMIT 50", w), holder: sackHolders.find((h) => h.address === w) ?? null });
    }
    if (p === "/stream") {
      const o = req.headers.origin ?? "";
      const h = { "content-type": "text/event-stream", "cache-control": "no-cache", connection: "keep-alive", "x-accel-buffering": "no" };
      if (ORIGINS.some((r) => r.test(o))) h["access-control-allow-origin"] = o;
      res.writeHead(200, h); res.write(`retry: 3000\n\n`);
      clients.add(res); const hb = setInterval(() => res.write(`: hb\n\n`), 20e3);
      req.on("close", () => { clearInterval(hb); clients.delete(res); });
      return;
    }
    if (p === "/health") return send(req, res, 200, { ok: true, clients: clients.size, events: db.prepare("SELECT COUNT(*) c FROM ev").get().c, block: kvGet("block") });
    send(req, res, 404, { error: "not found" });
  } catch (e) { send(req, res, 500, { error: e.message }); }
}).listen(PORT, "127.0.0.1", () => log("northpole feed on", PORT));
