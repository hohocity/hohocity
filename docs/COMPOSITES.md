# Composites in Ho Ho City

Ho Ho City is built around one Montra composite and the tools to trade, copy, inspect and create more of them.

## What a Montra composite is

A Montra composite is one ERC-20 token that holds a fixed recipe of 1 to 16 assets on Elysium. It has no owner, no management fee and no upgrade path. The creator seeds exactly one share; the first share is split so the creator receives 0.999 and 0.001 is locked forever. From then on, minting a share requires the recipe's assets (through Montra's `CompositeZapV3` or directly), and redeeming a share returns the assets pro rata.

Some launch tokens are flagged to pay holder rewards. When a flagged token sits inside a composite, its holder rewards can be collected for the composite with `harvest(mask)` and land in the composite's reward legs (WHYPE, KNTQ or MONTRA depending on the token's quote). Montra never pushes those rewards to a contract, so someone has to call `harvest`. Anyone can.

References: [Montra Composites](https://composites.montramarkets.xyz) and the [Montra docs](https://composites.montramarkets.xyz/docs).

## Santa's Sack #44

| | |
| --- | --- |
| Composite | Santa's Sack, Montra composite #44 |
| Address | `0x9671f16fdd4032480d3a5aeb3669aa9fa34707ee` |
| Share token | $SACK, `0xC5cB19aF63b9000E43DAaEbaCd8FF4b2418CC3a9` |
| Chain | Elysium, 99901 |
| Starting share price | about $10 |
| Assets | 8 (6 weighted tokens + 2 reward legs) |
| Claim mask | 95 |

Starting recipe (`src/basket.json` and `server/config.json`):

| Asset | Address | Starting weight | Role |
| --- | --- | --- | --- |
| BLOB | `0x547a2a9c5af6e4372ead794e80eaf3f42dbbaaac` | 30% | Core, pays holder rewards |
| CHAMELEON | `0xd662d66ec991a3eae4ecbda34327264c53d4cf38` | 25% | Core, pays holder rewards |
| LEASH | `0x0d442948a8748f0296af853c85ec054d875c010f` | 15% | Core, pays holder rewards |
| MONTRA | `0x063f7cc5339f92a5fd7baf3d22233044fda1f327` | 10% | Core, pays holder rewards |
| IMG | `0x50406a751c7daf490b38e4ca118243c2e3b6fafc` | 10% | Core, pays holder rewards |
| Troy | `0x597e37295e8ee74d55969def5007dd5afb3a6b2a` | 10% | Core, pays holder rewards |
| WHYPE | `0xba876237b0f021a6c6d852d6c26e107997cc5e81` | reward leg | Collects wrapped HYPE rewards |
| KNTQ | `0xe45a355d9e9cad2ad85f2d03e3ee3102a036acf0` | reward leg | Collects KNTQ rewards |

The weights are the starting mix. Like any composite, the live weights drift with prices and with rewards; the dashboard and Montra's API show the current mix. The two reward legs are real assets of the composite, use slots in the 16-asset limit, and each requires at least 1,000,000 base units.

Every core token was screened from Montra's token list for actually paying holder rewards: 476 tokens paid holders at the time of the screen and these six passed the liquidity, age, holder and volume checks. All six are flagged as claim legs in the composite's claim mask. That is what makes the sack fill: its shares collect the holder rewards of six tokens at once. The keeper calls `harvest` on a schedule so those rewards do not sit uncollected.

## $SACK and the vault

$SACK is the share token of Santa's Sack #44. It launched on Montra with a 1% trade fee and the fee vault as the fee recipient. Every fee the city earns meets in one contract, `SackRounds` at `0xac1e9046ee3ebb2441b9b97715311f29a27894ba`:

- Montra's creator fee on every $SACK trade: 0.6% of volume at launch, 0.5% once the pool has grown.
- The 1% exchange cut on every order placed in the SACK Exchange.

A $SACK trade made inside the SACK Exchange pays both. Network fees for the vault's worker come off the top. Then, up to once an hour, a round splits what is left evenly:

- **50% buys $SACK in its Montra pool and burns it.** The contract verifies that total supply fell by the amount bought.
- **50% mints Santa's Sack #44 through CompositeZapV3** at the value of the tokens inside and sends the new shares to every $SACK holder in proportion to their balance at the start of the round.

There is no staking and no claiming for $SACK holders: hold $SACK in your own wallet and the next round pays your share. A payout under 0.0005 baskets is carried forward until it adds up. A round only runs when the fees cover at least ten times its own network cost and 0.01 HYPE; quiet hours simply join the next round. The gas worker is refilled from fees within fixed limits.

The vault is not upgradeable. Its owner can pause it and, while paused with no payout running, withdraw what is inside except baskets already set aside for holders. The live ledger is on the [SACK dashboard](https://hohocity.xyz/?sack).

## The SACK Exchange

Open it with `B` in town, `E` at a Market Lane stall, or directly at [hohocity.xyz/?trade](https://hohocity.xyz/?trade). It is a full order desk themed as a winter arcade hall:

- **SACK** tab: buy, sell, mint, redeem, collect rewards, prepare the original seed and see the current recipe weights. Buys and sells route through Montra's CompositeZapV3 by default (the "via basket" route), with the direct pool available as an option.
- **Token** tab: search or browse every Montra token and composite, chart it, review price impact, minimum received and costs, then buy or sell. Up to six exact-input swaps can share one Universal Router call; custom percentages split one budget across the chosen tokens.
- **Create composite** tab: start from the SACK template or pick any 2 to 16 assets. Set weights or exact quantities, choose a ticker and launch. HYPE-funded creation runs in one transaction through a one-time constructor; held-asset creation builds a wallet call with exact approvals.
- **Portfolio** tab: the connected wallet's holdings, created composites and recent trades.

How orders settle:

- Prices, routes and minimums are read from the chain and simulated before the wallet prompt. The 1% exchange cut is shown before signing; buys pay it in HYPE on spend, sells pay it from the sold asset.
- Approvals are exact. Token sales can use an ERC-20 allowance to Permit2 plus a ten-minute Permit2 allowance to the router.
- Wallets that batch calls (EIP-5792) settle approvals and the order in one request. Ordinary wallets use the one-time seller contract `CityExit` for basket sales and redemptions: approve the shares to your next contract address, then deploy the one-time contract, which pays the city cut and sends the rest to you.
- After every order the app checks the receipt, the destination, the token transfers and the net balances before it celebrates.
- One active wallet at a time; pinned markets and watch lists are kept in the browser.

## Building your own composite

From `Create composite`:

1. Pick the SACK template or search the Montra asset catalog by name, ticker or contract address. Required reward legs are added automatically and use slots in the 16-asset limit.
2. Give the composite a ticker (2 to 6 letters or digits); the display name is `North Pole <TICKER>`.
3. Set weights for a HYPE-funded launch or exact quantities for a held-assets launch.
4. Review the simulation and sign.

With HYPE, `CustomPole` buys exact amounts of every leg through the Universal Router with a cap per leg, wraps HYPE, approves the factory for exactly the seed units, creates the composite and sends 0.999 of the first share to the sender. The factory locks 0.001 forever. The one-time helper is recorded by the factory as the creator. Excess HYPE returns to the sender and the helper leaves no code behind.

With held assets, the wallet calls the factory's `create` directly, so the wallet is recorded as the creator. Missing allowances need separate exact approvals.

## Live addresses

See [contracts/README.md](../contracts/README.md) for all addresses and verification commands, and [docs/DATA.md](DATA.md) for the data and privacy notes. The contracts are unaudited; use amounts you are comfortable with.
