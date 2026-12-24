// HO HO HOLD: build the SACK recipe from live data.
// node scripts/recipe.mjs [--testicles] [--name SACK] [--price 10]
// Writes data/recipe-preview.json: sorted assets, units for the first share, claimMask, and the create() calldata.
import fs from "node:fs";
import { createPublicClient, http, parseAbi, encodeFunctionData } from "viem";
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i < 0 ? d : args[i + 1]; };
const WITH_T = args.includes("--testicles");
const NAME = opt("--name", "SACK"), SYMBOL = opt("--symbol", NAME), PRICE = Number(opt("--price", "10"));
const API = "https://api.montramarkets.xyz", RPC = "https://rpc.montramarkets.xyz";
const WHYPE = "0xba876237b0f021a6c6d852d6c26e107997cc5e81", KNTQ = "0xe45a355d9e9cad2ad85f2d03e3ee3102a036acf0";
const MONTRA = "0x063f7cc5339f92a5fd7baf3d22233044fda1f327";
const FACTORY = "0x8263e6da770ee872c48a57e934fc633f519205ab";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(p) { for (let i = 0; i < 8; i++) { try { const r = await fetch(API + p); if (r.status === 429) { await sleep(1000 * (+r.headers.get("retry-after") || 2)); continue; } if (r.ok) return await r.json(); } catch {} await sleep(1200); } throw new Error("api " + p); }
async function rpc(method, params) { const r = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }); const j = await r.json(); if (j.error) throw new Error(j.error.message); return j.result; }

// The basket: pinned by ADDRESS (copycat tickers exist). w = weight in % of the first share's value.
// Weights are liquidity-aware: deep tokens carry the basket, thin payers (<$20K mcap) stay at 3%.
import liveBasket from "../src/basket.json" with {type:"json"};
const BASKET = liveBasket.filter(l=>!l.reward).map(({s,a,w,claim})=>({s,a,w,claim}));
if (BASKET.reduce((x, b) => x + b.w, 0) !== 100) throw new Error("weights must sum to 100");

const legs = [];
for (const b of BASKET) {
  const as = await get(`/api/composites/assets?search=${b.a}&limit=5`);
  const hit = as.assets.find((x) => x.address === b.a);
  if (!hit) throw new Error("not routable/listed: " + b.s);
  if (!hit.route?.hops?.length) throw new Error("no route from HYPE: " + b.s);
  const t = await get(`/api/tokens/${b.a}`);
  if (t.symbol !== b.s) throw new Error(`symbol mismatch ${b.s} vs ${t.symbol}`);
  const px = t.priceUsd;
  if (!(px > 0)) throw new Error("no price " + b.s);
  // units for the first share, rounded to 6 significant digits, plus check against the 1e6 floor
  const tokens = (PRICE * b.w / 100) / px;
  const units = BigInt(Math.round(Number(tokens.toPrecision(6)) * 1e6)) * 10n ** BigInt(hit.decimals - 6);
  if (units < 1000000n) throw new Error("below floor " + b.s);
  legs.push({ ...b, decimals: hit.decimals, priceUsd: px, mcapUsd: t.marketCapUsd, holders: t.holders, vol24hUsd: t.volume24hUsd,
    recipientKind: t.recipientKind, feePips: t.totalFeePips, quote: t.quote, rewardAsset: hit.rewardAsset, route: hit.route.hops.map((h) => h.kind + ":" + h.fee).join(" > "),
    tokens: Number(tokens.toPrecision(6)), units: units.toString(), usd: +(tokens * px).toFixed(4) });
  await sleep(200);
}
// reward legs: native-HYPE payers need WHYPE, KNTQ payers need KNTQ, MONTRA payers need MONTRA (already a core leg)
const need = new Set();
for (const l of legs.filter((l) => l.claim)) need.add(l.rewardAsset === "0x0000000000000000000000000000000000000000" ? WHYPE : l.rewardAsset);
for (const r of need) if (!legs.find((l) => l.a === r)) legs.push({ s: r === WHYPE ? "WHYPE" : r === KNTQ ? "KNTQ" : r, a: r, w: 0, claim: false, reward: true, decimals: 18, units: "1000000", tokens: 1e-12, usd: 0 });
if (legs.length > 16) throw new Error("too many assets: " + legs.length);

// on-chain checks: every claim leg answers rewardAsset() as the API says (the factory reads exactly this)
const pc = createPublicClient({ transport: http(RPC) });
for (const l of legs.filter((l) => l.claim)) {
  const r = (await pc.readContract({ address: l.a, abi: parseAbi(["function rewardAsset() view returns (address)"]), functionName: "rewardAsset" })).toLowerCase();
  if (r !== l.rewardAsset) throw new Error(`rewardAsset mismatch ${l.s}: chain ${r} api ${l.rewardAsset}`);
}
legs.sort((x, y) => (BigInt(x.a) < BigInt(y.a) ? -1 : 1));
let claimMask = 0n;
legs.forEach((l, i) => { l.index = i; if (l.claim) claimMask |= 1n << BigInt(i); });

const data = encodeFunctionData({ abi: parseAbi(["function create(string name, string symbol, address[] assets, uint256[] units, uint256 claimMask) returns (address)"]), functionName: "create", args: [NAME, SYMBOL, legs.map((l) => l.a), legs.map((l) => BigInt(l.units)), claimMask] });
const total = legs.reduce((x, l) => x + l.usd, 0);
const out = { name: NAME, symbol: SYMBOL, at: new Date().toISOString(), factory: FACTORY, sharePriceUsd: +total.toFixed(4), claimMask: claimMask.toString(), claimMaskHex: "0x" + claimMask.toString(16),
  assets: legs.map((l) => l.a), units: legs.map((l) => l.units), legs, createCalldata: data };
fs.writeFileSync(new URL("../data/recipe-preview.json", import.meta.url), JSON.stringify(out, null, 1));
console.log(`${NAME}: ${legs.length} assets, share ≈ $${total.toFixed(2)}, claimMask ${out.claimMaskHex}`);
for (const l of legs) console.log(String(l.index).padStart(2), l.s.padEnd(10), l.a, (l.claim ? "CLAIM" : l.reward ? "reward" : "     "), String(l.w).padStart(3) + "%", "$" + l.usd, l.tokens, l.route ?? "");
