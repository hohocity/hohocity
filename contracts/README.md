# Contracts

Ho Ho City uses four small Solidity contracts alongside Montra's public registry, factory, CompositeZapV3, Universal Router, Permit2 and pools. All source is in this folder; the compiled initcode the browser ships is in `src/*-init.json`, `src/assembler.json` and `src/cityFee.ts`.

| File | Used for |
| --- | --- |
| `NorthPole.sol` | One-transaction launch of a SACK-template composite with native HYPE. |
| `CustomPole.sol` (contract `CityBuy`) | One-transaction launch of a custom composite from the Exchange's Create tab, funded with HYPE. |
| `CityExit.sol` | One-time seller contract so an ordinary (non-batching) wallet can sell or redeem basket shares and pay the city fee. |
| `SackRounds.sol` | The fee vault: collects the city's fees, buys and burns $SACK, and mints Santa's Sack #44 for $SACK holders. |

## How each contract fits

### One-shot launchers (`NorthPole.sol`, `CustomPole.sol`)

- Constructor-only contracts. They leave no code and no balance behind.
- They swap native HYPE to exact amounts of every leg through the Montra Universal Router with a cap per leg, approve the composite factory for exactly the seed amounts, and call `create(...)`.
- The wallet receives 0.999 of the first share; the factory locks the other 0.001 share.
- Unused HYPE goes back to the caller. The city cut (1%) is settled from the HYPE actually spent and sent to the vault.
- Every leg is delivery-checked. A short credit, wrong token or missing fee unwinds the whole launch.
- `NorthPole` is used for the fixed SACK recipe. `CustomPole` handles arbitrary catalog picks with up to 16 assets, including reward legs.

### Seller contract (`CityExit.sol`)

- Ordinary wallets that cannot batch calls sell or redeem shares in two confirmations: approve the exact share amount to the seller's own next contract address, then deploy this one-time contract.
- It pulls the shares, pays 1% to the city vault and has the zap / composite send the rest to the seller.
- No code, approval or balance is left behind.

### Fee vault (`SackRounds.sol`)

- Every $SACK trade pays Montra's creator fee to the vault (0.6% at launch, 0.5% once the pool has grown, on a 1% coin), and every SACK Exchange order pays its 1% cut to the vault. A $SACK trade placed in the Exchange pays both.
- The vault is not upgradeable. It can be paused by the owner.
- Its worker (`server/rounds.mjs`, run by cron) verifies the vault runtime, the bytecode-matched SACK launch and the fixed recipe before doing anything. It simulates every step first.
- A round can run every hour. After network costs, it splits available HYPE in half: half buys $SACK in its Montra pool and burns it (the vault checks that total supply fell by the amount bought); half mints Santa's Sack #44 through CompositeZapV3 at the value of the tokens inside and sends shares to every $SACK holder in proportion to balance at the start of the round.
- Addresses with a payout under 0.0005 baskets are carried to the next round. A round requires fees of at least ten times its network cost and 0.01 HYPE; quiet hours roll into the next round. The gas worker is refilled from fees within fixed limits.
- While paused with no payout running, the owner can withdraw everything in the vault except baskets already set aside for holders.
- Live vault: `0xac1e9046ee3ebb2441b9b97715311f29a27894ba`.

## Live addresses (Elysium, chain 99901)

| Item | Address |
| --- | --- |
| $SACK token | `0xC5cB19aF63b9000E43DAaEbaCd8FF4b2418CC3a9` |
| Santa's Sack #44 (composite) | `0x9671f16fdd4032480d3a5aeb3669aa9fa34707ee` |
| Fee vault (`SackRounds`) | `0xac1e9046ee3ebb2441b9b97715311f29a27894ba` |
| Exchange cut recipient | `0x62D69839565726f9bdb1c3822bf95e3A0765da26` (the vault) |
| Montra registry | `0xF1E2FA75422F889e565F3142bdbf60B28dce2aa7` |
| Composite factory | `0x8263E6DA770ee872c48A57E934Fc633f519205ab` |
| CompositeZapV3 | `0x8D92c4691A737840C7555Fc00FbbB84df5190490` |
| Universal Router | `0xA13f7611115752DEB2B13813BDDE16A5073e4b45` |
| Permit2 | `0x000000000022D473030F116dDEE9F6B43aC78BA3` |
| V4Quoter | `0x379F556c5a748BD7Cc9baF0F7A344094Ac1814f5` |
| PoolManager | `0xE2e105d3F7209A9DA11f83cCf3E7398a753823F1` |

## Compile and verify

```bash
node scripts/compile-seed.mjs       # recompiles the launchers and checks the four shipped initcodes
node scripts/compile-rounds.mjs     # compiles SackRounds.sol
node scripts/verify-sack.mjs        # read-only: compares registry, factory, assets, claim mask and recipe to Solidity
npm test                            # typecheck, assets, rules, routes, exchange, atomic, initcode, feed
```

`compile-seed.mjs` compiles with Solidity 0.8.30 (`viaIR`, optimizer 100 runs, `evmVersion: paris`, metadata bytecode hash none) and asserts the compiled initcode matches `src/assembler.json`, `src/custom-init.json`, `src/buy-init.json` and `src/exit-init.json`.

## Fork tests

`scripts/check-fork.mjs` runs the Exchange flows against a local Anvil fork of Elysium. Start Anvil with a public read-only upstream, then run the modes you want:

```bash
anvil --host 127.0.0.1 --port 18549 --fork-url https://rpc.montramarkets.xyz --chain-id 99901 --accounts 0 --hardfork cancun
node scripts/check-fork.mjs all
# modes: tokens, sack, seed, manual, mint, markets, sack-pool, batch
```

The full run covers pool and basket buys and sales, split orders, Permit2 approvals, redeem, mint, harvest, prepare, HYPE-funded template creation, catalog creation and a held-assets launch. `check-rounds.mjs` tests vault rounds and holder payouts with 5,003 synthetic holders; `rehearse-launch.mjs` runs the launch plan on a private fork.

## Notes

- The contracts are unaudited. The one-shot launchers are experimental by design; use amounts you are comfortable with.
- The app checks the registry, factory, zap and vault runtime on start and refuses to send value if they have changed.
- Approvals are always for the exact amount and never unlimited.
- Read-only simulation and receipt checks run before the UI treats an order as settled.
