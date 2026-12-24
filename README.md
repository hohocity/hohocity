<p align="center"><img src="https://cdn.jsdelivr.net/gh/hohocity/hohocity@5e3584de11608b8a6ff07e8407aca642f5a17001/docs/brand/x-banner.png" alt="Ho Ho City: the Christmas town that runs on trades" width="100%"></p>

# Ho Ho City

**The Christmas town that runs on trades.**

[![tests](https://github.com/hohocity/hohocity/actions/workflows/test.yml/badge.svg?branch=main)](https://github.com/hohocity/hohocity/actions/workflows/test.yml)

<p align="center">
  <a href="https://hohocity.xyz"><b>Enter Ho Ho City at hohocity.xyz</b></a> &nbsp;·&nbsp;
  <a href="https://hohocity.xyz/?trade"><b>SACK Exchange</b></a> &nbsp;·&nbsp;
  <a href="https://hohocity.xyz/?sack"><b>$SACK dashboard</b></a>
</p>

[Live site](https://hohocity.xyz/) &nbsp;·&nbsp; [SACK Exchange](https://hohocity.xyz/?trade) &nbsp;·&nbsp; [$SACK dashboard](https://hohocity.xyz/?sack) &nbsp;·&nbsp; [Source](https://github.com/hohocity/hohocity) &nbsp;·&nbsp; [How it uses composites](#how-ho-ho-city-uses-composites)

![Ho Ho City](https://cdn.jsdelivr.net/gh/hohocity/hohocity@5e3584de11608b8a6ff07e8407aca642f5a17001/docs/screens/01-town.jpg)

## What it is

**Ho Ho City is a live 3D Christmas town in the browser that turns real Montra trades into scenes, with the SACK Exchange built into the middle of it: a trading desk for Montra tokens and composites.**

Santa's Sack #44 and the six Montra tokens in its recipe each have a place in the village. A buy from $10 sends Santa's sleigh over the rooftops. A burn sends a coal cart down the rails into the furnace. A mint or a new composite rolls out of the toy factory. A harvest rings the bell over the tree. A big sell wakes Krampus. The furnace, the cameras, the voices and the bells all follow real chain events.

Walk in and play with no wallet. When you want to trade, press **B** or open the SACK Exchange to buy or sell any Montra token or composite, buy, mint, redeem or harvest Santa's Sack #44, or create a new composite in one transaction.

## How Ho Ho City uses composites

Ho Ho City was built for the **Montra Composites Competition** (December 2026). Composites are what the town is built around, not a side feature:

- **Santa's Sack #44 is one Montra composite.** It is an ERC-20 at `0x9671f16fdd4032480d3a5aeb3669aa9fa34707ee` whose basket is a fixed recipe of eight assets: six Montra tokens that pay holder rewards (BLOB 30%, CHAMELEON 25%, LEASH 15%, MONTRA 10%, IMG 10%, Troy 10%) and two reward legs (WHYPE and KNTQ). The six core tokens are all claim legs (claim mask 95). Minting a share takes the eight assets in their current proportions; redeeming a share returns them pro rata.
- **One share collects six reward streams.** Because the six core tokens pay holder rewards, one Santa's Sack share has a claim on all six at once. Montra never pushes holder rewards to a contract, so someone has to call `harvest(95)`; the city's keeper does it on a schedule and holders can call it from the Exchange. The rewards land inside the sack as WHYPE and KNTQ, raising the value of every share.
- **$SACK is a separate Montra coin, not a share of #44.** It is the city's token at `0xC5cB19aF63b9000E43DAaEbaCd8FF4b2418CC3a9` (1,000,000,000 supply), launched on Montra with HYPE as its quote and the city vault as its fee recipient. Holders of $SACK are paid in Santa's Sack #44 shares: in a vault round, half the fees mint new #44 shares through CompositeZapV3 and send them to $SACK holders pro rata. The coin and the composite both use the ticker SACK, so the addresses matter.
- **The SACK Exchange is the front end for composites.** It buys and sells composite shares in the composite's own pool or through the composite zap, mints and redeems Santa's Sack #44, harvests its rewards, trades any other Montra composite, and creates new composites from the SACK recipe or from 2 to 16 chosen assets, funded with HYPE in one transaction or from tokens already held.
- **The town visualises the activity.** Every eligible mint, redeem, pool buy, pool sell, harvest, creation and arbitrage in Santa's Sack #44, plus trades, burns, reward payouts and Montra buybacks of the six recipe tokens, becomes a live scene in the village.
- **Fees feed a composite-aware vault.** The 1% cut on every Exchange order and Montra's creator fee on $SACK trades both go to `SackRounds`. Its worker claims and converts fee assets to HYPE, then runs an hourly round: half buys and burns $SACK, half mints Santa's Sack #44 for $SACK holders. There is no staking or claiming; holding $SACK is enough.

## Live links and addresses

| | |
| --- | --- |
| Live site | [hohocity.xyz](https://hohocity.xyz/) |
| SACK Exchange | [hohocity.xyz/?trade](https://hohocity.xyz/?trade) |
| $SACK dashboard | [hohocity.xyz/?sack](https://hohocity.xyz/?sack) |
| Santa's verdict | [hohocity.xyz/?verdict](https://hohocity.xyz/?verdict) |
| $SACK coin (Elysium, chain 99901) | `0xC5cB19aF63b9000E43DAaEbaCd8FF4b2418CC3a9` |
| Santa's Sack #44 composite | `0x9671f16fdd4032480d3a5aeb3669aa9fa34707ee` |
| Fee vault (`SackRounds`) | `0xac1e9046ee3ebb2441b9b97715311f29a27894ba` |
| X | [@hohocity](https://x.com/hohocity) |

## The town

![Ho Ho City square](https://cdn.jsdelivr.net/gh/hohocity/hohocity@5e3584de11608b8a6ff07e8407aca642f5a17001/docs/screens/02-square.jpg)

- **Play or Watch.** Pick a character and walk, jog, sprint, jump, look around and throw snowballs. Or press Watch and the town's director flies to every live event with title cards and voice callouts; between events it tours the landmarks with live numbers.
- **Real events, real scenes.** Eligible buys ($10 or more of a recipe token, and Santa's Sack pool buys) send Santa's sleigh from the Sleigh Port to a cottage on Holder Hill. Burns of the six recipe tokens send an elf pushing a coal cart down the rails into the Furnace. Mints and creations run the Toy Factory conveyor and roll out a wrapped gift. Redeems burst a present open in the square. Harvests ring the bell and presents rain under the tree; holder reward payouts from the six tokens do the same. Arbitrage that mints and pool-sells, or pool-buys and redeems in one transaction, sends a sneaky elf up the brass scale. MONTRA buybacks from Montra's own buyback lane bring Santa out to shovel coal into the furnace. A sell from $250 wakes Krampus, who steals a present from the tree until three snowballs chase him off. The biggest buy of the UTC day sets off fireworks and a banner.
- **A living village.** Day and night, drifting snow, aurora, a towering tree, the clock tower, Market Lane stalls, the Sleigh Port, the furnace, the toy factory, Holder Hill, the SACK Exchange, the Ferris wheel, the carousel and the Aurora Line railway. The Ferris wheel turns with 24-hour basket volume, the carousel spins while anyone is trading, and each confirmed buy from the Exchange drops a parcel and raises a new cottage.
- **Things to do.** Ride the **Aurora Line** around the city from the plaza or Aurora Station, ride the **Ferris wheel** and **carousel**, fly **Sleigh Mail**, run the **ice slalom**, **Reindeer trail**, **Express courier**, **Night photographer**, **Temper the steel**, **Tower chimes**, **Lamplighter** and **Lost freight**, try **snowball target practice**, race down the **sled hill**, and find five **daily gift hunt** presents hidden in new places every UTC day.
- **Advent calendar.** Five doors open at midnight UTC on 21, 22, 23, 24 and 25 December 2026: four timed challenges in town and a Christmas finale whose fireworks scale with the basket's 24-hour volume.
- **Santa's voice.** Spoken wallet callouts, character voices, original music and a full set of seasonal sound effects. Audio starts after the first click, with mute and volume controls.
- **Phones.** Touch controls, a low-graphics mode and lighter model and texture sets. Settings store volume, character, name and graphics locally.

## The SACK Exchange

| SACK tab | Token tab |
| --- | --- |
| ![SACK Exchange, SACK tab](https://cdn.jsdelivr.net/gh/hohocity/hohocity@5e3584de11608b8a6ff07e8407aca642f5a17001/docs/screens/04-exchange-sack.jpg) | ![SACK Exchange, token tab](https://cdn.jsdelivr.net/gh/hohocity/hohocity@5e3584de11608b8a6ff07e8407aca642f5a17001/docs/screens/05-exchange-token.jpg) |

| Create composite | On a phone |
| --- | --- |
| ![Create a composite](https://cdn.jsdelivr.net/gh/hohocity/hohocity@5e3584de11608b8a6ff07e8407aca642f5a17001/docs/screens/06-create-composite.jpg) | <img src="https://cdn.jsdelivr.net/gh/hohocity/hohocity@5e3584de11608b8a6ff07e8407aca642f5a17001/docs/screens/09-phone.jpg" width="250" alt="SACK Exchange on a phone"> |

Open it with **B** in town, **E** at a Market Lane stall, or at [hohocity.xyz/?trade](https://hohocity.xyz/?trade) (`/?market` opens the same desk). It has four parts: **SACK**, **Token**, **Create composite** and **Portfolio**, plus a link to the $SACK dashboard.

### SACK tab

The desk for Santa's Sack #44, the composite at `0x9671...`. Use **Buy**, **Sell**, **Mint**, **Redeem** and **Collect**, or open **SACK tools** for **Prepare SACK**, **Watch packing** (a 3D workshop preview, no transaction) and a link to the composite's pool on Montra. The chart switches between the sack's own pool and the six recipe tokens, with the live recipe weights shown alongside.

- **Buy.** Enter HYPE; that amount is the most you will pay, including the 1% city cut. **Via basket** (the default) sends HYPE into Montra's CompositeZapV3 through the one-time `CityBuy` helper: the zap buys the recipe assets with HYPE and mints Santa's Sack shares straight to your wallet. The helper checks you received the expected shares, charges 1% of the HYPE actually spent and returns unused HYPE. **Direct pool** buys shares from Santa's Sack's own Montra pool through the Universal Router, only when the pool is listed and the measured price impact is 10% or less.
- **Sell.** Enter shares or pick 25, 50, 75 or 100%. The 1% cut is taken in shares and the other 99% is sold. **Via basket** redeems the shares into the eight assets with `zapOut` and swaps each asset into HYPE with its own minimum. An atomic wallet (EIP-5792) bundles any approval, the sale and the 1% transfer into one request. An ordinary wallet uses the two-step `CityExit` helper: approve the shares to your own next contract address, then deploy the one-time contract, which sends 1% of the shares to the city, has Montra swap the rest for HYPE and leaves no code, balance or approval behind. **Direct pool** sells in Santa's Sack's pool with the same 10% impact limit.
- **Mint.** Enter shares to mint. The app reads `previewMint` for the exact amounts of all eight assets (including WHYPE and KNTQ), takes an exact approval for each missing allowance (capped at the expected amount plus slippage and never more than your balance), then sends one atomic batch that mints the shares and transfers 1% of the minted shares to the city. The fee comes out of the shares, not HYPE.
- **Redeem.** Enter shares. 1% of the entered shares goes to the city in shares; the other 99% is redeemed for the eight underlying assets with per-asset minimums. Atomic wallets batch the fee transfer and the redemption. Ordinary wallets use `CityExit` in redeem mode.
- **Collect rewards.** Calls `harvest(95)` on the composite, claiming every pending holder reward from the six recipe tokens. The rewards land in the sack's WHYPE and KNTQ legs and raise the value of every share. Anyone may call it and pays only gas; the city's keeper also calls it about every six hours.
- **Prepare SACK** (in SACK tools). Sends the one-time `NorthPole` helper in buy-only mode. It buys the eight original seed amounts (with 1% headroom), or with "Only buy missing amounts" just the shortfall against your wallet, delivers the tokens to you, charges 1% of the HYPE actually spent and returns the rest. It does not create a composite.

### Token tab

The market browser for every Montra token and composite.

- **Market lists.** **Tokens**, **Composites** and **SACK six**, with search, trending tokens and lookup by contract address. The verified $SACK coin is pinned at the top with a seal; other tokens using the ticker are not it. Selecting Santa's Sack #44 jumps to the SACK tab.
- **Charts.** Drawn with TradingView Lightweight Charts from Montra's trade history: the selected token or composite pool, or a composite's legs with their live weights.
- **Tokens.** Buy with HYPE or sell for HYPE through the Universal Router on a reviewed route. Each hop is checked against Montra's listing: contiguous currencies, sorted pool keys, either a zero hook with a fee up to 1% or Montra's dynamic-fee lane hook, and the keccak256 of the pool key must equal Montra's pool id. The 1% cut is included in the HYPE you enter on a buy, and taken from the sold token on a sell, inside the same router call.
- **Composites.** Choose **Direct pool** to trade the share token in its own composite pool, or **Via basket** to use CompositeZapV3 and the composite's underlying routes. If a composite has no listed pool the desk uses the basket route. Buys through the basket go through `CityBuy`; sells from ordinary wallets go through `CityExit`.
- **Approvals.** Never unlimited. A first token sale can take an exact ERC-20 approval to Permit2 and an exact Permit2 allowance to the router that expires in ten minutes; batching wallets can combine those with the sale in one request. Composite basket sells approve the zap for the exact shares. `CityExit` needs only the exact share approval to your own next contract address.
- **Quotes.** Prices, routes and minimums are simulated against the chain before you are asked to sign. The ticket shows expected output, minimum received, price impact (measured against a 0.1% probe trade), pool fees per hop and the exact 1% cut.

The router library in `src/router.ts` also supports a multi-token split order (one HYPE budget divided across the six recipe tokens, up to six exact-input swaps with separate minimums in one Universal Router call). It is covered by `scripts/check-exchange.mjs`; the shipped Exchange places single-market orders.

### Create composite tab

- **Start from the SACK template or pick tokens.** The template keeps the eight-asset Santa's Sack recipe with all six weights editable (BLOB 30, CHAMELEON 25, LEASH 15, MONTRA 10, IMG 10, Troy 10; WHYPE and KNTQ stay in as reward legs). **Pick tokens** searches Montra's catalog and takes any 2 to 16 assets; if a picked token pays holder rewards, its reward asset is added automatically as a leg (WHYPE when the reward asset is native). Weights must add up to 100%. Every leg needs at least 1,000,000 base units.
- **Name.** Choose a ticker of 2 to 6 letters or digits. The composite is named `North Pole <TICKER>` with symbol `NP<TICKER>`.
- **Fund with HYPE.** One transaction deploys a one-time helper: `NorthPole` for the template, `CustomPole` for picked tokens. It swaps native HYPE for exact amounts of every leg through the Universal Router with a cap per leg, wraps WHYPE in place for the WHYPE leg, approves the factory for exactly the seed amounts, calls `factory.create`, and delivers 0.999 of the first share to your wallet while the factory locks 0.001 forever. Unused HYPE returns to you, the helper leaves no code behind, and the 1% cut is 1% of the HYPE actually spent. The one-time helper is what Montra records as the creator.
- **Use held assets.** For picked tokens you type the exact quantity of each asset; for the template you size the seed in HYPE and it quotes the quantities. Reward legs are included at the 1,000,000-unit floor. Your wallet must hold each amount plus 1% extra for the city cut, needs exact approvals to the factory, and the `create` call plus the 1% transfers settle in one atomic batch. Your wallet is recorded as the creator. Each missing allowance is a separate confirmation.
- Created composites appear in Portfolio under Created (a launch confirmed from this browser is also remembered here) and are listed on Montra, using the factory and registry checked on chain.

### Portfolio tab

Positions (priced token and composite holdings with a trade shortcut), Created (Montra creator records and launches confirmed from this browser) and History (recent indexed swaps). Works read-only with a pasted public address.

### How orders stay safe

- **Chain first.** Quotes, costs, minimums and fee amounts come from Elysium RPC and simulation. Market lists and charts come from Montra's API, and every listed asset is rechecked on chain before an order is built: symbol, decimals, factory registration, pool ids, route hops and the SACK recipe and claim mask. If a reviewed venue address, the factory or the recipe changes, trading pauses with a message instead of sending value.
- **Exact approvals only.** Token to zap, token to Permit2, Permit2 to router (ten-minute expiry), asset to factory, shares to `CityExit`. The vault's own swap path resets its Permit2 allowance to zero after use.
- **Batching where supported.** `wallet_getCapabilities` is queried on Elysium (chain 99901). Wallets that report atomic support can settle approvals, the order and the 1% transfer in one `wallet_sendCalls` request; a batch is accepted only if it is atomic, on chain 99901 and has one successful receipt. Other wallets settle approval steps separately.
- **Receipts are verified.** Before the app shows success it checks the mined status, sender, destination, calldata and value against the reviewed order, the expected token deliveries to the buyer from Transfer logs, the exact 1% transfers to the city, the factory creation event and the creator's 0.999 share. A speed-up or repricing is accepted only if the order itself is unchanged.

## Santa's Sack #44 and $SACK

Santa's Sack #44 is the composite: one ERC-20 token whose basket holds six Montra coins plus two reward legs. $SACK is the separate city coin whose holders receive Santa's Sack shares from the vault.

| Token | Starting weight | Role |
| --- | --- | --- |
| BLOB | 30% | core, pays holder rewards |
| CHAMELEON | 25% | core, pays holder rewards |
| LEASH | 15% | core, pays holder rewards |
| MONTRA | 10% | core, pays holder rewards |
| IMG | 10% | core, pays holder rewards |
| Troy | 10% | core, pays holder rewards |
| WHYPE | reward leg | collects wrapped HYPE rewards |
| KNTQ | reward leg | collects KNTQ rewards |

All six core tokens were screened for actually paying holder rewards and are flagged as claim legs (claim mask 95: every asset except the two reward legs). Montra never pushes rewards to a composite, so a keeper calls `harvest` on a schedule and the rewards land in the WHYPE and KNTQ legs inside the sack. The weights above are the starting mix; live weights drift with prices and rewards. The full recipe, addresses and mechanics are in [docs/COMPOSITES.md](docs/COMPOSITES.md).

### Where the fees go

Two on-chain fees meet in one vault, `SackRounds` at `0xac1e9046ee3ebb2441b9b97715311f29a27894ba`:

| Fee | Rate | Taken in |
| --- | --- | --- |
| Ho Ho City exchange cut | 1% of every order in the SACK Exchange | HYPE on HYPE buys; the sold token or shares on sells; shares on mint and redeem; 1% extra of each asset on held-asset launches; HYPE on actual spend for HYPE-funded launches and Prepare |
| Montra creator fee on $SACK | 0.6% at launch, 0.5% once the pool has grown, on a 1% total swap fee | HYPE, claimed from $SACK's Montra launch pool |

The exchange cut goes to the vault whenever the vault's runtime code matches the approved build, which it does on chain today; the same rule is built into the one-time helpers, with `0x62D69839565726f9bdb1c3822bf95e3A0765da26` as the fallback recipient if the vault's code does not match. Montra's creator fees on $SACK already name the vault as the fee recipient. A $SACK trade placed in the Exchange pays both.

What the vault does with the fees (`server/rounds.mjs`):

1. **Collect.** `collect()` pulls Montra creator fees from the fee lane when they are worth the gas. Exchange fees arrive directly from orders.
2. **Turn every fee into HYPE.** WHYPE is unwrapped (`unwrap`), fee shares of a composite are redeemed into their assets (`unpack`), and other tokens are swapped to HYPE (`convert`) on reviewed routes, each only when it clears its gas cost and passes price-impact and minimum-output checks.
3. **Refuel the worker.** `refuel` pays the operator wallet a small gas float out of the fees, capped by the `tank` (most the operator may hold) and `dailyFuel` (most per UTC day).
4. **Run at most one round an hour.** A round runs only when the HYPE is at least the owner's minimum round size, at least ten times the round's estimated network cost including holder payouts, and the operator's purse can finish the payouts. The worker also shrinks the amount (up to eight times) until both halves stay under 1% price impact, and checks the owner's minimum conversion floors. `run` then:
   - records every $SACK holder balance inside the transaction in batches of 32 (excluding the vault, the pool manager and the burn address) and checks the total against total supply;
   - **50% buys $SACK in its own Montra pool and burns it.** The vault verifies that total supply fell by exactly the amount bought.
   - **50% mints Santa's Sack #44 through CompositeZapV3** at the value of the tokens inside it; unspent HYPE stays in the vault.
5. **Pay holders.** In batches of up to 32 wallets, $SACK holders receive the newly minted Santa's Sack shares in proportion to their balances at the snapshot. No staking, no claiming: hold $SACK in your wallet and the next round pays it. A payout below `minPay` (0.0005 share today) adds up in `owed` for that holder until it is worth sending; anyone can call `settle(address)` to deliver it. An address that cannot receive shares keeps its claim and never blocks the other holders.

The vault is not upgradeable. Its owner sets the operator, per-round cap, conversion floors, gas tank and daily fuel, minimum payout and pause. While paused with no payout running, the owner can withdraw the vault's assets except baskets already set aside for holders (`owedTotal`). The operator key is a separate hot wallet that only sends the vault's own calls. The contracts are unaudited.

As of 25 December 2026 the vault is switched on and not paused: cap 20 HYPE per round, gas tank 0.5 HYPE refilled up to 1 HYPE per UTC day, minimum payout 0.0005 share. No round has run yet; the vault has claimed its first creator fee and is waiting for its first round. The [$SACK dashboard](https://hohocity.xyz/?sack) shows the current round, totals and every on-chain receipt.

| $SACK dashboard | Santa's verdict |
| --- | --- |
| ![SACK dashboard](https://cdn.jsdelivr.net/gh/hohocity/hohocity@5e3584de11608b8a6ff07e8407aca642f5a17001/docs/screens/07-sack-dashboard.jpg) | ![Santa's verdict](https://cdn.jsdelivr.net/gh/hohocity/hohocity@5e3584de11608b8a6ff07e8407aca642f5a17001/docs/screens/08-verdict.jpg) |

- **$SACK dashboard** (`/?sack`): the verified $SACK coin's price, 24h change, market cap, 24h volume, holders and creator fee, the buyback policy, running totals for the vault (shares burned, baskets sent to holders, HYPE waiting and gas paid), claimable creator fees, the vault's on-chain ledger of claims, conversions, buybacks (HYPE spent per round), burns, distributions, redemptions and gas refuels, and how payouts work.
- **Santa's verdict** (`/?verdict`): enter any public wallet address. A wallet holding Santa's Sack #44 shares or any one of its six recipe tokens lands on the Nice List; an empty basket lands on the Naughty List. It is just for fun. Save the card or post it to X: publishing stores a public 1200x630 card snapshot and opens a ready-to-send X post.

## More scenes

| Live in the square | The toy factory packs a sack |
| --- | --- |
| ![Live events in the square](https://cdn.jsdelivr.net/gh/hohocity/hohocity@5e3584de11608b8a6ff07e8407aca642f5a17001/docs/screens/03-live-square.jpg) | ![The toy factory packs a sack](https://cdn.jsdelivr.net/gh/hohocity/hohocity@5e3584de11608b8a6ff07e8407aca642f5a17001/docs/screens/10-factory.jpg) |

## Films

![The Last Delivery poster](https://cdn.jsdelivr.net/gh/hohocity/hohocity@5e3584de11608b8a6ff07e8407aca642f5a17001/docs/screens/film-poster.jpg)

<p align="center"><img src="https://cdn.jsdelivr.net/gh/hohocity/hohocity@5e3584de11608b8a6ff07e8407aca642f5a17001/docs/screens/film-preview.gif" width="480" alt="The Last Delivery preview"></p>

<p align="center"><a href="https://github.com/hohocity/hohocity/releases/download/v1.0.0/ho-ho-city-the-last-delivery-720p.mp4"><b>Watch The Last Delivery, 2 minutes 17 seconds, MP4 (67 MB)</b></a></p>

**The Last Delivery** (2:17, 24 fps) is the finished Ho Ho City film: the town, the SACK Exchange, custom basket creation, live scenes of every kind and the final sleigh run at night. It is attached to the GitHub release, not committed to git:

- [ho-ho-city-the-last-delivery-720p.mp4](https://github.com/hohocity/hohocity/releases/download/v1.0.0/ho-ho-city-the-last-delivery-720p.mp4) (67 MB, 1280x600 web copy)
- [ho-ho-city-the-last-delivery-master.mp4](https://github.com/hohocity/hohocity/releases/download/v1.0.0/ho-ho-city-the-last-delivery-master.mp4) (237 MB, 1920x900 master)
- [ho-ho-city-the-last-delivery.srt](https://github.com/hohocity/hohocity/releases/download/v1.0.0/ho-ho-city-the-last-delivery.srt) (English captions)
- [ho-ho-city-trailer-1080p.mp4](https://github.com/hohocity/hohocity/releases/download/v1.0.0/ho-ho-city-trailer-1080p.mp4) (95 MB, 1 minute 44 seconds trailer, 1920x1080 at 48 fps)

## How it works

```
Elysium RPC + Montra API
        |
  server/feed.mjs -----> np.db (SQLite) -----> /api/np/* (state, events, replay, boards, stream)
        |
  browser: React 19 + three.js + Rapier + viem
        |
        +--> Play / Watch: event queue, director, voices, sound effects
        |
        +--> SACK Exchange: quotes and simulations -> wallet -> router / CompositeZapV3 / one-time helpers
        |
        +--> server/rounds.mjs (fee vault) + server/keeper.mjs (harvest) + server/watch-sack.mjs (official $SACK) + server/cards.mjs (verdict cards)
```

1. **Live feed.** `server/feed.mjs` reads Elysium logs and Montra's public API: trades in the six recipe tokens from Montra's trade history; burns, holder-reward payouts and claims from chain logs; MONTRA buybacks from the buyback burner's transfers; and Santa's Sack #44's creations, mints, redeems, harvests, pool trades and arbitrage from Montra's composite activity. It keeps eligible events for 14 days in SQLite (`np.db`), marks the biggest buy of each UTC day, counts confirmed tagged purchases toward the village's building sites, streams events over SSE and serves state, a 24-hour replay, leaderboards and a wallet's own events.
2. **Event to scene.** `src/game/sceneRules.ts` decides what qualifies and `src/game/Events.tsx` turns each event into a set piece, toast, voice line and minimap marker. `DirectorCam.tsx` cuts between shots.
3. **The town.** The village is a Blender-baked GLB with Cycles lightmaps, drawn in three.js with React Three Fiber, postprocessing and Rapier physics. Roads, residents, the railway, the Ferris wheel, the carousel, the furnace, the factory, Holder Hill and the Exchange are driven by real state. Lighter models and textures load on phones; weaker GPUs drop effects and resolution first.
4. **Trading.** `src/wallet.ts`, `src/router.ts`, `src/seed.ts`, `src/catalog.ts`, `src/markets.ts` and `src/atomic.ts` build quotes, encode Universal Router and CompositeZapV3 calls, validate every pool, simulate orders, handle exact approvals and EIP-5792 batches, and verify receipts. The one-time helpers are compiled from `contracts/` into `src/*-init.json` and `src/assembler.json`; `src/cityFee.ts` holds the approved vault runtime hash that the app and the helpers check.
5. **Vault and keepers.** `server/rounds.mjs` is the vault worker: verify the launch and vault, collect fees, convert them to HYPE, refuel the operator, run hourly rounds and pay holders. `server/keeper.mjs` harvests Santa's Sack #44's holder rewards, `server/watch-sack.mjs` verifies the official $SACK coin from the creator's own launch, and `server/cards.mjs` renders Santa's verdict cards on a loopback worker.
6. **Blender and films.** The town, lightmaps, characters, props and the sack are built with Blender 5.2 (scripts in `blender/` and docs in [blender/README.md](blender/README.md)). The finished films and captions are attached to the GitHub release.

## Stack

- React 19, TypeScript and Vite 8
- three.js r187, React Three Fiber, drei, postprocessing and Rapier physics
- viem and TradingView Lightweight Charts
- Node 24 with the built-in `node:sqlite` module for the live feed, `@napi-rs/canvas` for verdict cards
- Solidity 0.8.30 with `solc` and Anvil fork tests for the one-time helpers and the fee vault
- Blender 5.2 (Cycles bakes) and glTF-Transform for the town and characters
- Cloudflare Pages configuration for static hosting (`wrangler.jsonc` and `functions/api/img.ts`)

## Run it locally

```bash
npm install
npm run dev        # http://127.0.0.1:5195
npm test           # typecheck, assets, scenes, routes, exchange, atomic, initcode, feed
npm run build      # static output in dist
npm run preview    # http://127.0.0.1:5195
```

Outside hohocity.xyz the frontend reads the live feed from `https://hohocity.xyz/api/np`, so the town works in local dev with real live data. To run your own feed locally, start `server/feed.mjs` in another terminal (Node 24, no npm dependencies):

```bash
NP_DIR=./np-data NP_PORT=8796 node server/feed.mjs
```

Useful URL parameters: `?play` skips the title, `?trade` (or `?market`) opens the SACK Exchange and adding `&official` selects the verified $SACK coin, `?sack` opens the $SACK dashboard, `?verdict` opens Santa's verdict, `?watch` starts Watch mode, `?tx=0x...` opens a receipt, `?q=low` or `?q=4k` pins graphics quality, and `?time=0.81` pins the town clock to evening (0 is midnight, 0.5 is noon).

`npm test` runs the type checker, validates every shipped asset, checks scene rules, tests pedestrian routes (12 loops against 219 obstacles), exercises the Exchange router, split orders, atomic submission and settlement verification, compiles the Solidity and compares the initcode byte for byte, and runs the feed server against a synthetic database. The same checks run on every push in GitHub Actions (`.github/workflows/test.yml`), followed by `npm run build`. Fork and rehearsal checks are listed in [contracts/README.md](contracts/README.md).

## Deploy

The live site at [hohocity.xyz](https://hohocity.xyz) serves the static build and proxies `/api/np/*` to `server/feed.mjs` (Node 24, `127.0.0.1:8796`, data in `np.db`). `/api/img` is the logo proxy and `/v/*` is served by the loopback card renderer (`server/cards.mjs`, systemd unit in `server/hoho-cards.service`). The cron workers are `server/rounds.mjs` (vault), `server/keeper.mjs` (harvest) and `server/watch-sack.mjs` (official $SACK check).

For a static copy on Cloudflare Pages:

```bash
npm run build
npx wrangler pages deploy dist --project-name hohocity
```

A static copy still needs a host for `/api/np/*`; point it at the live feed or run `server/feed.mjs` behind a reverse proxy. For the vault and keepers, see [contracts/README.md](contracts/README.md).

## Contracts

| Contract | Purpose |
| --- | --- |
| `contracts/NorthPole.sol` | One-time helper for the fixed eight-asset SACK recipe: HYPE-funded launch of the SACK template, and the buy-only Prepare SACK mode. |
| `contracts/CustomPole.sol` | `CustomPole`: one-time HYPE-funded launch of a 2-16 asset custom composite. `CityBuy`: one-time wrapper for HYPE basket buys through CompositeZapV3 that charges the cut on actual spend and returns unused HYPE. |
| `contracts/CityExit.sol` | One-time contract for ordinary wallets to sell or redeem basket shares, paying the 1% cut in shares and leaving no code, allowance or balance behind. |
| `contracts/SackRounds.sol` | Fee vault: collects creator fees and the Exchange cut, converts fee assets to HYPE, refuels the operator, buys and burns $SACK each round and mints Santa's Sack #44 for $SACK holders. |

Live addresses, build and fork-test instructions, security properties and limits are in [contracts/README.md](contracts/README.md). The contracts are unaudited; use amounts you are comfortable with.

## Project structure

```
.github/
  workflows/test.yml       GitHub Actions: install, test and build every push
index.html                 page shell and social meta
src/
  main.tsx                 boot: dashboard, verdict, receipt or the city
  data.ts                  live feed store, SSE and replay
  wallet.ts                wallet connect, quotes, simulation, one-time helpers, receipts
  router.ts  seed.ts       Universal Router orders, split helper; SACK recipe, exact-cost seeds, launch and prepare builders
  catalog.ts  markets.ts   Montra asset catalog, market discovery, composite recipe resolution
  atomic.ts  cityFee.ts    EIP-5792 batching; 1% fee, treasury and vault runtime check
  basket.json  elysium.json  compiled helper initcode (*-init.json, assembler.json)
  game/
    Game.tsx  Town3.tsx    canvas, physics, baked town, set pieces
    Events.tsx             chain events as scenes
    sceneRules.ts  advent.ts  outings.ts
    Hud.tsx  Splash.tsx    HUD, menus, title, character picker, My house, Advent
    Shop.tsx               SACK Exchange: SACK, Token, Create composite, Portfolio
    MarketBook.tsx  Candles.tsx  Portfolio.tsx  Catalog.tsx
    SackDashboard.tsx  Verdict.tsx  verdictArt.ts
    Activities.tsx  MiniGames.tsx  CityRail.tsx  RailSquare.tsx
    Furnace.tsx  Workshop.tsx  Reindeer.tsx  Deliveries.tsx  Npcs.tsx
    boot.ts  device.ts  textureStream.ts  Recovery.tsx
contracts/                 Solidity contracts and README
server/
  feed.mjs                 live feed, replay, boards, SSE
  watch-sack.mjs           official $SACK identity watcher
  keeper.mjs               holder-reward harvest keeper
  rounds.mjs               fee vault worker
  cards.mjs                verdict card renderer
  config.json              Santa's Sack recipe snapshot
public/
  game/                    town, lightmaps, characters, props, lite sets
  ph/                      Poly Haven CC0 textures, HDRI and street lamp
  audio/  fonts/  brand/    voices, music, SFX, fonts and logos
  draco/  tex/  share.jpg
blender/                   Blender build scripts and README
scripts/                   build, compile, check and fork-test scripts
docs/
  COMPOSITES.md            composites, the Exchange and the fee vault in detail
  DATA.md                  data, privacy and limits
  screens/  brand/         live screenshots, films poster and brand art
```

## Data and privacy

**No account, no email, no analytics and no API key. Playing needs no wallet. A wallet is connected only when the visitor chooses to trade, and every transaction is signed in the visitor's own wallet.**

- The browser reads Montra's public API and Elysium RPC directly, and the live feed from `/api/np/*`.
- `server/feed.mjs` keeps public chain events for 14 days in `np.db`: token, public wallet address, amount, USD value, transaction hash. No accounts, emails, cookies or analytics.
- Settings, character, gift-hunt progress, best scores and pinned markets stay in the browser's local storage and cache.
- A verdict card is public only when the visitor presses "Post on X". Card rendering runs on a loopback worker and stores the public card image.
- Vault and keeper keys live only on the operator's own server and are never in this repository.

Read the full note in [docs/DATA.md](docs/DATA.md).

## Credits

- Ho Ho City, HO HO HOLD, the SACK logo, banner, artwork, town, voices, music and films: made for this project. The sack and town are modelled and rendered in Blender.
- Built with Claude and Astra.
- 3D assets: Quaternius (Universal Base Characters, Modular Character Outfits, Universal Animation Library 1 and 2, Medieval Village MegaKit, Stylized Nature MegaKit), Grab3D character models, and Poly Haven textures, HDRIs and models. All CC0.
- Fonts: Instrument Serif, Inter and JetBrains Mono under the SIL OFL (files in `public/fonts`); Archivo under the SIL OFL for brand artwork.
- Charts: TradingView Lightweight Charts, Apache 2.0 (`public/lightweight-charts-LICENSE.txt`).
- Film score: synthesized layers and VSCO 2 Community Edition (CC0) recordings; narration through Kokoro voice synthesis.
- Montra name, logo, token data and public API belong to Montra; token names and logos belong to their owners.

The code is MIT licensed. The Ho Ho City brand, artwork, films and third-party assets are not; see [NOTICE](NOTICE).

<p align="center">
  <img src="https://cdn.jsdelivr.net/gh/hohocity/hohocity@5e3584de11608b8a6ff07e8407aca642f5a17001/docs/brand/avatar.png" width="72" height="72" alt="Ho Ho City">
</p>

<p align="center">
  <b>Ho Ho City</b> &nbsp;·&nbsp; <a href="https://hohocity.xyz">hohocity.xyz</a> &nbsp;·&nbsp; <a href="https://x.com/hohocity">@hohocity</a>
</p>

Ho Ho City is an independent community project for Montra and is not an official Montra product unless Montra says so. Nothing here is financial advice.
