// HO HO HOLD harvest keeper (FADE VPS, pm2 `northpole-keeper`). Montra never pushes holder rewards to contracts, so the
// sack only collects them when someone calls harvest(mask). This calls it on a schedule from a small keeper wallet the
// owner funds with a little HYPE for gas. It never holds or moves anything else, and it skips a run when there is
// nothing worth collecting or gas would cost more than the rewards.
//   key:    /opt/northpole/keeper.key (0x + 64 hex, chmod 600), never printed
//   config: /opt/northpole/config.json -> "sack" (the composite address); "keeperHours" (default 6)
import fs from "node:fs";
import { createPublicClient, createWalletClient, defineChain, http, parseAbi, formatEther } from "viem";
import { privateKeyToAccount } from "viem/accounts";

const DIR = process.env.NP_DIR ?? "/opt/northpole";
const log = (...a) => console.log(new Date().toISOString().slice(5, 19), ...a);
const chain = defineChain({ id: 99901, name: "Elysium", nativeCurrency: { name: "HYPE", symbol: "HYPE", decimals: 18 }, rpcUrls: { default: { http: ["https://rpc.montramarkets.xyz"] } } });
const pub = createPublicClient({ chain, transport: http() });
const ABI = parseAbi(["function claimMask() view returns (uint256)", "function harvest(uint256 mask)", "function assets() view returns (address[])"]);

const keyPath = DIR + "/keeper.key";
if (!fs.existsSync(keyPath)) { log("no keeper key at", keyPath, "- idle"); setInterval(() => {}, 1 << 30); }
else main();

async function main() {
  const account = privateKeyToAccount(fs.readFileSync(keyPath, "utf8").trim());
  const wallet = createWalletClient({ chain, transport: http(), account });
  log("keeper", account.address);
  for (;;) {
    const cfg = JSON.parse(fs.readFileSync(DIR + "/config.json", "utf8"));
    const hours = cfg.keeperHours ?? 6;
    try { if (cfg.sack) await run(cfg.sack, account, wallet); else log("no sack yet"); }
    catch (e) { log("run failed:", String(e.shortMessage ?? e.message).slice(0, 200)); }
    await new Promise((r) => setTimeout(r, hours * 3600e3));
  }
}

/** harvest every claim leg; if one reverts, leave it out (bisect the mask) so the rest still collect */
async function run(sack, account, wallet) {
  const bal = await pub.getBalance({ address: account.address });
  if (bal < 10n ** 15n) { log("keeper balance too low:", formatEther(bal), "HYPE"); return; }
  let mask = await pub.readContract({ address: sack, abi: ABI, functionName: "claimMask" });
  const bits = [];
  for (let i = 0n; i < 256n; i++) if ((mask >> i) & 1n) bits.push(i);
  const ok = async (m) => { try { await pub.simulateContract({ account, address: sack, abi: ABI, functionName: "harvest", args: [m] }); return true; } catch { return false; } };
  if (!(await ok(mask))) {
    let good = 0n;
    for (const b of bits) if (await ok(good | (1n << b))) good |= 1n << b; else log("leg", b, "reverts, skipped");
    mask = good;
  }
  if (!mask) { log("nothing harvestable"); return; }
  const gas = await pub.estimateContractGas({ account, address: sack, abi: ABI, functionName: "harvest", args: [mask] });
  const price = await pub.getGasPrice();
  log("harvest mask", "0x" + mask.toString(16), "gas", gas, "cost", formatEther(gas * price), "HYPE");
  const hash = await wallet.writeContract({ address: sack, abi: ABI, functionName: "harvest", args: [mask], gas: (gas * 12n) / 10n });
  const rc = await pub.waitForTransactionReceipt({ hash, timeout: 120e3 });
  log("harvested", hash, rc.status);
}
