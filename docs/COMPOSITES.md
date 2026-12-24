# Composites, the SACK Exchange and the fee vault

Ho Ho City is built around Montra composites on Elysium (chain 99901): one composite (**Santa's Sack #44**), one Montra coin (**$SACK**) whose holders are paid in that composite, the **SACK Exchange** that trades and creates composites, and the **SackRounds** vault that turns trading fees into an hourly $SACK buyback and Santa's Sack payouts.

References: [Montra Composites](https://composites.montramarkets.xyz) and the [Montra docs](https://composites.montramarkets.xyz/docs).

## The two SACKs at a glance

Both use the ticker SACK. They are different contracts with different jobs:

| | $SACK coin | Santa's Sack #44 composite |
| --- | --- | --- |
| Address | `0xC5cB19aF63b9000E43DAaEbaCd8FF4b2418CC3a9` | `0x9671f16fdd4032480d3a5aeb3669aa9fa34707ee` |
| What it is | A Montra launch token (1,000,000,000 supply) with HYPE as its quote | A Montra composite ERC-20 whose basket holds eight assets |
| Fee setup | 1% Montra swap fee, of which 0.6% is the creator fee (steps down to 0.5% once the pool has grown); fee recipient is the vault | Fixed recipe, claim mask 95; two of its eight assets are reward legs |
| Where you trade it | Token tab (pinned as the verified coin with a seal) | SACK tab of the Exchange (also reachable from the Composites list, which jumps to the SACK tab) |
| What it pays | Holders receive new Santa's Sack #44 shares from each vault round | Redeeming a share returns the eight recipe assets pro rata; its WHYPE and KNTQ legs collect holder rewards from the six core tokens |

The dashboard footer says the same thing in one line: "$SACK is the Ho Ho City token. Santa's Sack #44 is a separate Montra composite."

## What a Montra composite is

- A composite is an ERC-20 token whose reserves are a fixed recipe of assets on Elysium. Anyone can mint shares by supplying the recipe's assets in their current proportions, directly to the composite contract or through Montra's `CompositeZapV3`, which swaps HYPE for the right assets for you. Redeeming shares returns the assets pro rata.
- When a composite is created, seeding one share gives the creator 0.999 of that first share; the factory keeps 0.001 locked forever.
- Some Montra tokens are flagged to pay holder rewards. When such a token sits inside a composite, its reward payout is credited to the composite. Montra never pushes rewards into a composite contract, so someone has to call `harvest(mask)`; any address may do it. Each bit in `mask` is an asset slot. Rewards land in the composite's reward legs (WHYPE for wrapped native rewards, or the reward's own token such as KNTQ), which are ordinary assets of the basket and use slots in its recipe.
- Reward legs count toward the asset limit (the Exchange allows 2 to 16 assets in total including reward legs), and when a composite is seeded each asset needs at least 1,000,000 base units.

## Santa's Sack #44

| | |
| --- | --- |
| Composite address | `0x9671f16fdd4032480d3a5aeb3669aa9fa34707ee` (its share token is the composite itself) |
| Name and ticker on Montra | Santas sack / SACK |
| Factory | `0x8263E6DA770ee872c48A57e934Fc633f519205ab` |
| Created | 20 December 2026, tx `0x8b2380b6206ff961cc636c99c8988ed776a6c3f5a0bee9a84d972de744ef5205` |
| Assets | 8: six weighted tokens plus two reward legs |
| Claim mask | 95 (`0x5f`), bits 0, 1, 2, 3, 4 and 6: every asset except the two reward legs |
| Starting value | about $10 per share |

Starting recipe (`src/basket.json`, `server/config.json` and `data/recipe.json`):

| Index | Asset | Address | Starting weight | Role |
| --- | --- | --- | --- | --- |
| 0 | MONTRA | `0x063f7cc5339f92a5fd7baf3d22233044fda1f327` | 10% | core, pays holder rewards |
| 1 | LEASH | `0x0d442948a8748f0296af853c85ec054d875c010f` | 15% | core, pays holder rewards |
| 2 | IMG | `0x50406a751c7daf490b38e4ca118243c2e3b6fafc` | 10% | core, pays holder rewards |
| 3 | BLOB | `0x547a2a9c5af6e4372ead794e80eaf3f42dbbaaac` | 30% | core, pays holder rewards |
| 4 | Troy | `0x597e37295e8ee74d55969def5007dd5afb3a6b2a` | 10% | core, pays holder rewards |
| 5 | WHYPE | `0xba876237b0f021a6c6d852d6c26e107997cc5e81` | 0% (reward leg) | collects wrapped HYPE rewards |
| 6 | CHAMELEON | `0xd662d66ec991a3eae4ecbda34327264c53d4cf38` | 25% | core, pays holder rewards |
| 7 | KNTQ | `0xe45a355d9e9cad2ad85f2d03e3ee3102a036acf0` | 0% (reward leg) | collects KNTQ rewards |

Assets are stored sorted by address. The weights are the starting mix; like any composite, live weights drift with prices and with the rewards that accumulate in the legs. The dashboard and Montra's API show the current mix.

### How the sack fills

- All six core tokens were screened on Montra for actually paying holder rewards and are flagged in the claim mask, so one share has a claim on six reward streams at once. Rewards collect inside the composite as WHYPE and KNTQ, raising what each share is worth.
- `server/keeper.mjs` is the harvest keeper: about every six hours it reads `claimMask()` from the composite, calls `harvest(mask)` from a small keeper wallet, and skips the run if the wallet's HYPE is too low. It simulates first; if the full mask reverts it bisects the bits and harvests the legs that still work, so one broken leg never blocks the others.
- Holders do not have to wait for the keeper. **Collect rewards** in the SACK tab calls `harvest(95)` from the visitor's own wallet; it only costs gas, and the rewards belong to every share, not to the caller.
- The Exchange's **Collect** action and the keeper both target the same `harvest(mask)` entry point.

## The SACK Exchange

Open it with **B** in town, **E** at a Market Lane stall, or at `https://hohocity.xyz/?trade` (`/?market` is an alias). It is one panel with four sections: **SACK**, **Token**, **Create composite** and **Portfolio**.

### SACK tab (Santa's Sack #44)

| Action | What the transaction does | 1% city cut |
| --- | --- | --- |
| **Buy**, Via basket (default) | Deploys the one-time `CityBuy` helper (`src/buy-init.json`) which sends HYPE to `CompositeZapV3.zapIn`. The zap buys the recipe assets and mints Santa's Sack shares to the buyer. The helper checks the buyer received the exact expected shares, sums what each leg actually spent, and refunds unused HYPE. | 1% of HYPE actually spent, paid to the vault from the helper; the entered HYPE is the maximum total |
| **Buy**, Direct pool | Swaps HYPE to Santa's Sack shares in the composite's own Montra pool through the Universal Router in one `execute` call. Available only when the pool is listed. Blocked when the measured price impact is above 10%. | 1% in HYPE inside the same router call, included in the HYPE entered |
| **Sell**, Via basket | Using `CompositeZapV3.zapOut`, redeems the net shares into the eight assets and swaps each into HYPE with per-asset minimums. Atomic wallets batch approvals, `zapOut` and the fee transfer. Ordinary wallets use `CityExit` in two steps. | 1% of the entered shares, sent to the vault in shares; the other 99% is sold |
| **Sell**, Direct pool | Sells shares in the composite's own pool through the Universal Router. Same 10% price-impact block as the direct buy. | 1% of the entered shares moved to the vault inside the router call; the rest is swapped |
| **Mint** | Reads `previewMint(shares)` for the exact amounts of all eight assets. Each missing allowance is approved separately (exact amount, capped by slippage and by your balance). The final EIP-5792 batch calls `mint(shares, wallet, caps)` and transfers 1% of the minted shares to the vault. Requires an atomic-capable wallet. | 1% of the shares minted, taken from the shares received |
| **Redeem** | Redeems the entered shares for the eight underlying assets with per-asset minimums. Atomic wallets batch the 1% share transfer and `redeem`. Ordinary wallets use `CityExit` in redeem mode. | 1% of the entered shares, sent to the vault in shares; 99% is redeemed |
| **Collect** | Calls `harvest(claimMask)` on the composite. | none (caller pays gas) |
| **Prepare SACK** (SACK tools) | Deploys `NorthPole` in buy-only mode. With exact-output swaps it buys the eight original seed amounts (each plus 1% headroom), or only the shortfall against your wallet when "Only buy missing amounts" is ticked, and delivers the tokens to you. | 1% of HYPE actually spent, paid by the helper; unused HYPE returns |
| **Watch packing** (SACK tools) | Plays the toy factory packing animation. | no transaction |

The SACK tab also shows the composite's own pool reserve, a chart toggle between the composite's pool and the six core tokens with the live recipe weights alongside, and a $SACK dashboard link.

### Token tab

- **Market book.** Three lists: Tokens, Composites and SACK six (the six core tokens), with search, trending tokens and lookup by contract address. The verified $SACK coin from the creator's own launch is pinned on the Tokens list with a seal. Picking Santa's Sack #44 redirects to the SACK tab.
- **Chart.** TradingView Lightweight Charts drawn from Montra's candle data. For a composite it also lists the legs and live weights; composites without a listed pool show the underlying-routes note instead of candles.
- **Token orders.** A token buy is HYPE to token, a sell is token to HYPE, through the Montra Universal Router using the pool route attached to the token's Montra listing. `src/catalog.ts` validates that route before use: at most five hops, contiguous currencies starting from native HYPE, sorted pool keys, a zero hook with fee up to 1,000,000 pips or the dynamic-fee lane hook (`0x6b12...f8EC`, fee 8388608, tick spacing 200), and `keccak256(abi.encode(currency0, currency1, fee, tickSpacing, hooks))` must equal Montra's listed pool id. Buys with HYPE need no allowance. Sells use Permit2: an exact ERC-20 approval to Permit2 when needed, then an exact Permit2 allowance to the router that expires in ten minutes.
- **Composite orders.** Two routes, shown as a toggle when the composite has a listed pool:
  - **Direct pool**: trades the composite share token in its own Montra pool through the Universal Router. If there is no listed pool, the desk uses the basket route.
  - **Via basket**: uses `CompositeZapV3`. Buys go through the one-time `CityBuy` helper with HYPE and mint shares to the buyer; sells redeem the shares through `zapOut` and swap the assets to HYPE, either in an atomic batch (with any approvals) or through `CityExit`.
- **Split orders in the router.** `src/router.ts` contains a split order builder that divides one HYPE budget across the six core tokens by basis points, producing up to six exact-input swaps in a single Universal Router call, each with its own minimum. `scripts/check-exchange.mjs` tests it. The shipped interface places single-market orders.

### Create composite tab

- **SACK template.** Starts from the fixed eight-asset Santa's Sack recipe. All six weights can be changed as long as they total 100%; WHYPE and KNTQ remain as reward legs.
- **Pick tokens.** Searches Montra's catalog and accepts 2 to 16 assets in total. When a picked token pays holder rewards, its reward asset is added automatically as an extra leg (WHYPE when the reward asset is native). Extra reward legs are seeded at the 1,000,000 base-unit floor.
- **Identity.** Ticker of 2 to 6 letters or digits. The composite is `North Pole <TICKER>` with symbol `NP<TICKER>`.
- **Fund with HYPE (one transaction).**
  - Template: `NorthPole` (initcode in `src/assembler.json`), compiled with Solidity 0.8.30, viaIR, optimizer 100 runs, evmVersion paris. The constructor takes the eight units and HYPE caps. It wraps HYPE for the WHYPE leg, runs exact-output swaps for the other legs through the Universal Router within each cap, approves the factory for exactly the seed units, calls `factory.create` with claim mask 95, checks the factory pulled exactly the units and left zero allowance, delivers 0.999 of the first share to the caller and refunds unused HYPE. It requires `msg.value == spend + spend/100` and pays 1% of the HYPE actually spent to the vault.
  - Picked tokens: `CustomPole` (initcode in `src/custom-init.json`) accepts 2 to 16 sorted asset rows, each with units, cap and up to five HYPE pools (only native-start routes, zero or lane hook, no cycles). Reward assets are quoted and bought at the floor, WHYPE is wrapped in place, every leg is delivery-checked, the factory seed is approved exactly, and the same fee and refund logic applies.
  - How units are chosen: for the template, the entered HYPE (minus the 1% fee and a slippage reserve) is split across the six weights, exact-input quotes turn each share into units, and the reward legs get the floor. For picked tokens, each asset gets its weight share of the HYPE budget, an exact-input quote sets its units, and the reward legs are reserved first at the floor with an exact-output quote. In both cases caps are exact-output costs plus the selected slippage, and the order reverts if the budget or any leg falls short.
  - The one-time helper is the address Montra records as the creator, and it leaves no code or balance behind.
- **Use held assets.** The wallet must already hold every seed unit plus 1% extra of each asset for the city cut. Exact approvals go to the factory (one confirmation per missing allowance; reward legs included at the floor for picked tokens). The final EIP-5792 batch calls `factory.create` directly and transfers 1% of each seed unit to the vault. The wallet is recorded as the creator. Requires an atomic-capable wallet.
- **Checks.** `verifyVenue` checks chain 99901 and compares registry entries for the Universal Router, Permit2, Quoter and CompositeZapV3 with `src/elysium.json`; `checkFactory` checks that the registry's `compositeFactory` matches and that Santa's Sack #44 is registered as a composite with it. Orders refuse to build if a reviewed address, pool id, listing, decimal or symbol changed. For creation orders `src/catalog.ts` re-reads each picked asset's symbol, decimals and reward asset on chain and compares them with Montra's listing.

### Portfolio tab

Positions (tokens and composite shares priced from Montra, with a shortcut back to the Token tab), Created (the wallet's Montra creator records plus launches confirmed from this browser) and History (recent indexed swaps). Works read-only with a pasted address.

### How an order is assembled and verified

- **Quotes** come from the chain: `V4Quoter.quoteExactInput` for swaps, `CompositeZapV3.zapIn` / `zapOut` and `redeem` / `previewMint` simulation for baskets. Price impact compares the order with a 0.1% probe. Slippage is selectable from 0.25% to 3% (internal bounds 0.01% to 5%); every fill carries its own minimum and the Universal Router call has no allow-revert flags, so a short fill reverts the whole transaction.
- **Router order encoding** (`order` in `src/router.ts`): one `execute(commands, inputs, deadline)` call to `0xA13f...4B45`. Each fill is an exact-input swap along the reviewed pool path with its own minimum; buy orders end with a sweep that returns unused HYPE to the buyer. If the city cut applies, an extra first input takes 1% in the spent asset. `route(token, sell)` reverses the reviewed hop list for sells and rejects disconnected or wrong-destination paths; `order` allows at most six buys and a single fill for a sell. `split(amount, bps)` divides integer amounts by basis points with the remainder added to the largest weight, and `minimum(amount, bps)` applies the chosen slippage. `verifyVenue` checks the registry before each review.
- **One-time helpers** are raw initcode deployed through the wallet (`to` omitted). Each constructor validates chain 99901, the caller, the deadline and the amounts, does the work, checks every delivery and the exact fee, refunds leftovers, and returns empty runtime code so nothing persists.
- **CityExit** (`contracts/CityExit.sol`, initcode in `src/exit-init.json`) is the ordinary-wallet exit. The seller first approves the exact share amount to the address their own next contract will get (`nonce + 1`; nobody else can deploy there). The next transaction deploys `CityExit`: it pulls `gross = net shares + fee` where `fee = gross / 100`, sends the fee shares to the vault (or the fallback recipient if the vault code hash does not match the approved runtime), then either approves `CompositeZapV3` for the net shares and calls `zapOut` to HYPE, or calls `redeem` in kind, with the seller as recipient. It requires zero leftover share balance, and in cash mode zero zap allowance.
- **Atomic batches** (`src/atomic.ts`) use EIP-5792: `wallet_getCapabilities` must report atomic support on chain 99901, then `wallet_sendCalls` with version 2.0.0 and `atomicRequired: true`, and polling `wallet_getCallsStatus` until it returns status 200 with an atomic single-receipt batch. The app never asks a wallet to switch or upgrade.
- **Receipt verification** (`verifySettlement` in `src/wallet.ts`): the mined receipt must be successful and match the reviewed sender, destination, value and calldata; token deliveries for the buyer must meet the ticket's minimums (checked from Transfer logs, including net credit for batch sales); the fee transfer must match exactly; a launch must emit the factory creation event and the buyer's balance must include 0.999 of the new share. The app accepts a repriced transaction only if the order itself is unchanged.

### Where the 1% cut goes

`src/cityFee.ts` sets the cut at `amount / 100` (integer division) and chooses the recipient: the vault `0xac1e...94ba` when the code at that address hashes to the approved runtime `0xd06a5646...772cd`, otherwise the fallback treasury `0x62D69839565726f9bdb1c3822bf95e3A0765da26`. On chain today the vault matches, so every Exchange cut goes straight to `SackRounds`. The one-time helpers make the same choice on chain by comparing `vault.codehash`. Montra's fee lane on the $SACK launch pool already names the vault as recipient.

## The $SACK coin and the SackRounds vault

$SACK is a Montra launch token: 1,000,000,000 supply, quote HYPE, creator wallet `0x48452E9289b9d8DCC3AB7b60bfA4306546AA9325`, fee recipient `0xac1e...94ba`. Its pool charges a 1% total swap fee at launch made up of a 0.6% creator fee (payable to the vault) and a 0.4% protocol fee; Montra's schedule reduces the creator fee to 0.5% once the pool has grown. Trading $SACK in the Exchange adds the Exchange's own 1% cut on top.

### Fees that feed the vault

| Source | Rate | Asset |
| --- | --- | --- |
| Exchange cut on HYPE buys (SACK buy via basket or direct pool, HYPE-funded launches, Prepare, token and composite buys) | 1% | HYPE |
| Exchange cut on sells (tokens, composite shares, SACK via basket or pool) | 1% | sold token or shares |
| Exchange cut on Mint and Redeem | 1% | Santa's Sack shares |
| Exchange cut on held-asset launches | 1% | each seed asset, 1% extra |
| Montra creator fee on $SACK trades | 0.6% now, 0.5% after the pool grows | HYPE from the $SACK launch pool |

Fees accrue either directly in the vault (Exchange cuts) or in Montra's fee lane (creator fees); the worker collects and converts them to HYPE before a round runs.

### What the vault does

`SackRounds` is not upgradeable. Immutable at deployment: `owner` (the admin) and `manager` (Montra's pool manager). Constants in code: the basket (Santa's Sack #44), the Universal Router, Montra's fee lane hook and CompositeZapV3. The owner sets `operator` and, through `configure`: `cap` (most HYPE a single round may spend), `tokenFloor` (least $SACK per HYPE accepted for the burn half), `basketFloor` (least #44 shares per HYPE accepted for the holder half), `tank` (most HYPE the operator may hold after a refill), `dailyFuel` (most HYPE refilled per UTC day), `minPay` (least share payout sent immediately) and `paused`. `bind` sets the $SACK token and its pool once and checks the pool key is the native HYPE pool with the lane hook.

The worker `server/rounds.mjs` runs under cron every two minutes and does nothing unless the vault is enabled, unpaused, the vault runtime hash matches the approved build, the official $SACK launch is verified (creator wallet, launch receipt, on-chain symbol and decimals, pool hook, fee recipient), and its operator key matches `operator()`.

1. **Rebuild holder balances.** It replays $SACK Transfer logs from the launch block to six blocks behind the head into a local state file and checks the sum against total supply.
2. **Refuel the gas purse.** If the operator's HYPE is below half the target (2.5 rounds of worst-case gas, capped at `tank`), `refuel(amount)` pays the operator from the vault within the remaining `dailyFuel`. The worker refuels before paying pending batches and again before starting a round, and tracks `totalFuel`.
3. **Continue a started round first.** If `pending` batches remain, the worker calls `pay(round, index, holders, weights)` for each batch hash the contract recorded, up to 24 per run.
4. **Collect and convert fees.** `collect()` calls the fee lane to claim accrued creator fees into the vault when they are worth the gas. Then, for up to eight fee assets per run: WHYPE is unwrapped with `unwrap(amount)`; composite fee assets are redeemed into their legs with `unpack(currency, amount, floors)` (bounded so baskets set aside for holders are never touched); every other asset is swapped to native HYPE with `convert(currency, amount, floor, deadline, path)` through the Universal Router using only reviewed pools, with Permit2 exact approval that is reset to zero afterwards. Each conversion must beat gas cost and pass minimum-output checks, and assets with no route are retried later.
5. **Run a round, at most hourly.** A round needs all of: at least one hour since `last`; the vault's HYPE rounded down to an even number, capped at `cap`; the amount at least the worker's configured minimum round size and at least ten times the estimated network cost of the whole round including holder payouts; the operator's purse able to finish the payouts; and both halves passing simulation. If price impact is too high, the worker halves the amount (up to eight tries). The burn quote must yield at least `tokenFloor` $SACK per HYPE and the basket order at least `basketFloor` shares per HYPE.
   - `run(expectedRound, deadline, Order{hype, minToken, shares, routes, maxSpend}, holders)` is called by the operator only. It first calls `snapshot`: holder addresses are passed as packed 20-byte sorted addresses in batches of 32, the contract reads `token.balanceOf` for each holder at that block and stores `keccak256(expected, index, batch, weights)`; the sum of balances must equal total supply minus the vault, the pool manager, the zero address and the dead address. It excludes those four.
   - `burnHalf` swaps `hype / 2` of native HYPE to $SACK in the $SACK launch pool through the Universal Router, requires the output to beat `minToken`, burns everything received with `token.burn`, and requires total supply to have fallen by exactly the amount burned and the vault's token balance to be unchanged.
   - `basketHalf` calls `CompositeZapV3.zapIn` with `hype / 2` to mint exactly `shares` of Santa's Sack #44 to the vault, accepting only pools on the reviewed list (native HYPE pools of the quote currencies, or pool keys with the lane hook). Unspent HYPE stays in the vault for the next round. `sharePot` records the shares to distribute.
6. **Pay holders.** `pay(expectedRound, index, holders, weights)` can be called by anyone once the batch hash was recorded; the worker calls the batches itself. For each holder, `fresh = sharePot * weight / eligible`. If the holder's accumulated `owed` plus `fresh` is at least `minPay`, the contract tries `basket.transfer(holder, total)`. If it succeeds the holder is paid; if the transfer reverts the amount stays in `owed` for that holder and never blocks the rest of the batch. Anyone can call `settle(holder)` later to pay any positive `owed` balance.
7. **Owner recovery.** While paused and with no payout pending, `recover(currency, amount)` lets the owner withdraw HYPE or any ERC-20. For the basket asset it can only take the balance above `owedTotal`, so shares already set aside for holders can never be withdrawn.

### Live vault state (read from the contract on 25 December 2026)

| Field | Value |
| --- | --- |
| Runtime code hash | Matches the approved build; the app's vault switch is active |
| Owner | `0x48452E9289b9d8DCC3AB7b60bfA4306546AA9325` (the creator wallet) |
| Token and pool | Bound to $SACK and its pool `0x0881e011...dc0854` |
| Paused | No |
| Round / last round | 0 / none yet |
| Totals | 0 $SACK burned, 0 shares distributed, 0 HYPE spent, 0 HYPE fuel; no pending batches, nothing owed |
| Per-round cap | 20 HYPE |
| Conversion floors | 830,434.87 $SACK per HYPE; 0.30687 Santa's Sack shares per HYPE |
| Gas tank and daily fuel | 0.5 HYPE maximum operator balance; 1 HYPE per UTC day |
| Minimum immediate payout | 0.0005 share |

The dashboard ledger on `/sack-ledger.json` shows the first `Claim` (about 0.03648 HYPE of creator fees), round 0 and the vault's HYPE balance waiting for the first hourly round. No round has executed yet. The values above are on-chain settings the owner can change; the dashboard always shows the current state.

### Town scenes from composites

`src/game/sceneRules.ts` decides what qualifies and `src/game/Events.tsx` turns each event into a set piece, toast, voice line and minimap marker. Events older than 45 seconds and events flagged as replay are shown as replay; live ones are voiced and streamed.

| Feed event | Source | Where it qualifies | Scene |
| --- | --- | --- | --- |
| buy | Montra trade history of the six core tokens | $10 or more | Santa's sleigh from the Sleigh Port to the buyer's cottage on Holder Hill |
| sell | Montra trade history of the six core tokens | $250 or more | Krampus leaves his cave and steals a present from under the tree; three snowballs send him back |
| burn | Transfer of a core token to the dead or zero address | any amount | elf pushes a coal cart down the rails into the furnace |
| buyback | MONTRA bought and burned by Montra's own buyback burner | any amount | Santa shovels coal into the furnace |
| reward | RewardsDistributed logs of the six core tokens | $1 or more | presents rain under the tree and the bell rings |
| pool_buy | Santa's Sack #44 activity API | any positive amount | sleigh delivery, labelled SACK |
| pool_sell | Santa's Sack #44 activity API | $250 or more | Krampus raid |
| mint / create | Santa's Sack #44 activity API (buy and mint rows) | any | toy factory conveyor rolls out a wrapped gift |
| redeem | Santa's Sack #44 activity API (redeem rows) | any | a present bursts open in the square |
| harvest | Santa's Sack #44 activity API | any | bell rings and presents fall under the tree |
| arb | A transaction whose activity has both a mint or buy and a pool sell, or both a pool buy and a redeem or sell | any | sneaky elf climbs the brass scale |
| biggest buy | The largest buy of the UTC day among the six core tokens | marked by the feed | fireworks and a banner |

The $SACK coin's own trades are not town scenes; the vault's burns and payouts are shown in its on-chain ledger on the dashboard. Feed data is public and kept for 14 days (`server/feed.mjs`), then deleted.

## Source map

| File | Role |
| --- | --- |
| `contracts/NorthPole.sol` | Fixed eight-asset helper: template launch and buy-only Prepare |
| `contracts/CustomPole.sol` | `CustomPole` custom launch and `CityBuy` HYPE buy wrapper |
| `contracts/CityExit.sol` | Ordinary-wallet sell or redeem in two confirmations |
| `contracts/SackRounds.sol` | Fee vault and hourly round logic |
| `src/router.ts` | Pool routes, Quoter quotes, price impact, slippage, Universal Router order encoding, split helper |
| `src/seed.ts` | Recipe costs, launch builders, ticker labels, factory check, vault ABI |
| `src/catalog.ts` | Asset catalog search, route validation, reward legs, seed units and caps |
| `src/markets.ts` | Token and composite discovery, on-chain identity checks, composite recipe resolution |
| `src/wallet.ts` | Connect, tickets, approvals, atomic submission, `CityExit`, receipt verification |
| `src/atomic.ts` | EIP-5792 capability check and `wallet_sendCalls` polling |
| `src/cityFee.ts` | 1% cut, fallback treasury and the vault runtime switch |
| `src/basket.json` | SACK recipe and seed units |
| `src/elysium.json` | Chain addresses and reviewed pools |
| `server/rounds.mjs` | Vault worker |
| `server/keeper.mjs` | Harvest keeper |
| `server/watch-sack.mjs` | Verifies the official $SACK launch from the creator wallet |
| `server/feed.mjs` | Live feed, state, replay, leaderboards, SSE |

## Live addresses

See [contracts/README.md](../contracts/README.md) for the full address table, build commands and fork notes. The contracts are unaudited; use amounts you are comfortable with.
