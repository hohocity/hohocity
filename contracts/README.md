# Contracts

Ho Ho City has four Solidity source files in this folder, producing five deployable contracts. They sit alongside Montra's public registry, factory, `CompositeZapV3`, Universal Router, Permit2, quoter and pools; none of Montra's code is copied here. The compiled initcode the browser ships is in `src/assembler.json` (NorthPole), `src/custom-init.json` (CustomPole), `src/buy-init.json` (CityBuy) and `src/exit-init.json` (CityExit). `src/cityFee.ts` holds the approved vault runtime hash and the 1% fee helper.

| File | Contract(s) | Used for |
| --- | --- | --- |
| `NorthPole.sol` | `NorthPole` (plus the shared `Settlement` library) | One-time helper for the fixed eight-asset SACK recipe: HYPE-funded launch of a SACK-template composite, and the buy-only Prepare SACK mode. |
| `CustomPole.sol` | `CustomPole`, `CityBuy` | `CustomPole`: one-time HYPE-funded launch of a custom composite of 2 to 16 assets. `CityBuy`: one-time wrapper for HYPE purchases of any composite through `CompositeZapV3`. |
| `CityExit.sol` | `CityExit` | One-time seller and redeemer for ordinary wallets, so basket shares can be sold or redeemed with exact approvals and nothing left behind. |
| `SackRounds.sol` | `SackRounds` | The fee vault: collects the Exchange cut and Montra creator fees, converts fee assets to HYPE, refuels the operator, buys and burns $SACK, and mints Santa's Sack #44 for $SACK holders. |

## How each contract fits

### `Settlement` and `Settlement.issue` (in `NorthPole.sol`)

Shared by the one-time HYPE-funded helpers (`NorthPole`, `CustomPole`, `CityBuy`).

- `Settlement.pay(limit, spent)`: requires `spent <= limit` and `msg.value == limit + limit / 100`. The fee is `spent / 100`, 1% of the HYPE actually spent, never on gas or refunded funds. It is paid to the vault when the vault's code hash equals the approved runtime (`0xd06a...772cd`), otherwise to the fallback recipient `0x62D69839565726f9bdb1c3822bf95e3A0765da26`, and `PlatformFee(recipient, spent, fee)` is emitted. Any leftover HYPE returns to the caller.
- `Settlement.deliver(token, amount)`: transfers and checks the receiver's balance rose by exactly `amount` and the helper's balance is zero. A short credit, wrong token or missing fee reverts the whole transaction.
- `Settlement.issue(factory, name, symbol, assets, units, mask)`: approves the factory for exactly each seed unit, calls `factory.create(...)`, checks the helper received exactly `0.999e18` of the first share, checks the factory pulled exactly `units` and left zero allowance, then delivers the 0.999 share to the caller. The factory keeps 0.001 locked.

### `NorthPole.sol`

Constructor-only initcode with no administrator and no runtime code left behind.

- **Launch mode** (`name` and `symbol` non-empty): the eight recipe assets, quantities and HYPE caps are supplied. It wraps HYPE for the WHYPE slot, runs exact-output swaps for the other legs through the Universal Router on fixed Montra HYPE pools with a cap per leg, seeds `factory.create` with claim mask 95, delivers 0.999 of the first share and refunds unused HYPE. The one-time helper is the creator Montra records.
- **Buy-only mode** (`name` and `symbol` empty): swaps the requested quantities of the eight assets to the caller without calling the factory. This is **Prepare SACK** in the Exchange: the wallet receives the original seed amounts (plus 1% headroom, or only the missing amounts) and pays 1% of the actual HYPE spend through `Settlement.pay`.
- Requires chain 99901, `deadline`, `msg.value == spend + spend / 100`, and that each active leg has a matching cap. Every leg is delivery-checked.

### `CustomPole.sol`

- **`CustomPole`**: HYPE-funded launch of a custom composite. Takes 2 to 16 asset rows sorted strictly by address, each with units (`>= 1,000,000`), a HYPE cap and a path of 1 to 5 hops starting at native HYPE. Every hop must use either a zero hook with a fee up to 1,000,000 pips or Montra's lane hook (`0x6b12...f8EC`, fee 8388608, tick spacing 200), with no cycles, and the WHYPE leg must be supplied as native HYPE with an empty path (the helper wraps it itself). It runs the swaps, calls `Settlement.issue` with the computed claim mask and `Settlement.settleFee`, and leaves no code or balance behind.
- **`CityBuy`**: constructor-only wrapper used for HYPE buys of composite shares through `CompositeZapV3.zapIn`. The caller sets the maximum spend per leg; `msg.value` must equal `limit + limit / 100`. It calls `zapIn{value: limit}` with the buyer as recipient, checks the buyer received exactly the quoted shares, sums the actual spend per leg (each at most its cap) and charges 1% of that actual spend with `Settlement.pay`. The zap returns unused HYPE directly to the buyer.

### `CityExit.sol`

Constructor-only contract for an ordinary wallet (no EIP-5792 support) to sell or redeem basket shares. The wallet first calls `approve` for the exact share amount to `getContractAddress(wallet, pendingNonce + 1)`: the address the following transaction, the contract deployment, will get, and one nobody else can deploy to. It then deploys `CityExit` with `(Sell{composite, shares, skipMask, minAssets, routes, minOut, to, deadline}, fee, cash, quote)`, where `shares` is the net amount to sell or redeem and `to` is the seller.

- Requires chain 99901, `msg.sender == to` (the seller), non-zero shares, `block.timestamp <= deadline`, and `fee == gross / 100` where `gross = shares + fee`.
- Pulls `gross` shares from the seller, sends `fee` shares to the vault (or the fallback recipient if the vault code hash does not match), and emits `ShareFee`.
- `cash = true` (sell): approves `CompositeZapV3` for the net shares, calls `zapOut` with the seller as recipient, and requires the zap allowance to be back at zero.
- `cash = false` (redeem): calls `redeem(shares, seller, skipMask, minAssets)`, sending the eight underlying assets to the seller with per-asset minimums.
- Requires zero leftover share balance and zero native balance. The constructor returns empty runtime code, so nothing persists. With `quote = true` (used through `eth_call` only) it returns the quoted amounts instead.

### `SackRounds.sol` (the fee vault)

`SackRounds` is a normal deployed contract and is not upgradeable. Immutable at deployment: `owner` (the admin) and `manager` (Montra's pool manager). Constants in code: the basket (Santa's Sack #44), the Universal Router, Montra's fee lane (`0x6b12...f8EC`) and `CompositeZapV3`. Owner-controlled entry points:

- `bind(token, expectedPool)`: once, binds the launched token ($SACK) and its pool key (`native HYPE / token`, lane hook, fee 8388608, tick spacing 200) and checks the passed pool id.
- `configure(operator, Rules{limit, minToken, minShare, tank, dailyFuel, minPay}, stop)`: sets the operator, per-round HYPE cap, minimum $SACK per HYPE (`tokenFloor`), minimum basket shares per HYPE (`basketFloor`), max operator balance after a refill (`tank`), daily refuel allowance (`dailyFuel`), minimum immediate share payout (`minPay`) and the pause switch.
- `recover(currency, amount)`: only while paused and `pending == 0`; sends the asset to the owner. For the basket asset it never touches the portion reserved for holders (`owedTotal`).

Operator and public entry points:

| Function | Caller | What it does |
| --- | --- | --- |
| `collect()` | operator | Claims accrued Montra creator fees from the fee lane into the vault; requires a positive gain. |
| `refuel(amount)` | operator | Pays the operator HYPE for gas from the vault, capped by `tank` and by `dailyFuel` per UTC day; tracks `totalFuel`. |
| `unwrap(amount)` | operator, liquid (not paused, no pending payout) | Unwraps WHYPE held as a fee into native HYPE. |
| `unpack(currency, amount, floors)` | operator, liquid | Redeems a composite fee asset into its underlying assets with minimums; never touches baskets reserved for holders. |
| `convert(currency, amount, floor, deadline, path)` | operator, liquid | Swaps a fee asset to native HYPE through the Universal Router on reviewed pools only (native HYPE pools or lane-hook pools), using an exact approval and a Permit2 allowance that is reset to zero after the swap. |
| `run(expectedRound, deadline, Order, holders)` | operator | Starts the next round: requires one hour since `last`, `expectedRound == round + 1`, an even HYPE amount between 2 wei and `cap`, deadline within 120 seconds. Snapshots holders, buys and burns $SACK with half, mints Santa's Sack #44 with `zapIn` for the other half, records `sharePot`. |
| `pay(expectedRound, index, holders, weights)` | anyone | Pays one recorded snapshot batch. Only accepts the exact batch whose hash was stored by `snapshot`. Shares go out at `sharePot * weight / eligible`; amounts below `minPay` accumulate in `owed`, a failed transfer is kept in `owed` for that holder. |
| `settle(holder)` | anyone | Sends that holder whatever is waiting in `owed`, whatever its size. |

Round details:

- `snapshot` reads every holder's `token.balanceOf` inside the transaction in batches of 32 packed sorted addresses (excluding the vault, manager, the zero address and `0xdead`), stores `keccak256(expected, index, holders, weights)` for each batch, and requires the sum of balances plus the balances of those excluded addresses to equal `totalSupply`.
- **Burn half:** swaps `hype / 2` to $SACK in its own launch pool through the router, checks `minToken`, calls `token.burn` on everything received and requires total supply to have fallen by exactly that amount and the vault's token balance to be unchanged. Emits `Burned(round, tokens, newSupply)`.
- **Basket half:** calls `zapIn{value: maxSpendTotal}` to mint an exact number of Santa's Sack shares to the vault, accepting only pools where every hop is on the reviewed list. Unused HYPE stays in the vault. Adds the minted shares to `totalShares`.
- The worker (`server/rounds.mjs`) decides when a round is worth running: it checks the vault runtime hash, verifies the official $SACK launch, rebuilds holder balances from Transfer logs, refuels the operator, finishes any pending payouts, collects and converts fees, simulates both halves (shrinking the amount up to eight times to stay under 1% price impact), checks the per-round minimum, the ten-times-network-cost rule, the operator's ability to finish payouts, `tokenFloor` and `basketFloor`, then sends `run`. See [docs/COMPOSITES.md](../docs/COMPOSITES.md) for the full walkthrough.

## Live addresses (Elysium, chain 99901)

| Item | Address |
| --- | --- |
| $SACK coin | `0xC5cB19aF63b9000E43DAaEbaCd8FF4b2418CC3a9` |
| Santa's Sack #44 composite (share token) | `0x9671f16fdd4032480d3a5aeb3669aa9fa34707ee` |
| Fee vault (`SackRounds`) | `0xac1e9046ee3ebb2441b9b97715311f29a27894ba` |
| Vault owner / $SACK creator wallet | `0x48452E9289b9d8DCC3AB7b60bfA4306546AA9325` |
| Fallback cut recipient | `0x62D69839565726f9bdb1c3822bf95e3A0765da26` |
| Montra registry | `0xF1E2FA75422F889e565F3142bdbf60B28dce2aa7` |
| Composite factory | `0x8263E6DA770ee872c48A57E934Fc633f519205ab` |
| CompositeZapV3 | `0x8D92c4691A737840C7555Fc00FbbB84df5190490` |
| Universal Router | `0xA13f7611115752DEB2B13813BDDE16A5073e4B45` |
| Permit2 | `0x000000000022D473030F116dDEE9F6B43aC78BA3` |
| V4Quoter | `0x379F556c5a748BD7Cc9baF0F7A344094Ac1814f5` |
| PoolManager | `0xE2e105d3F7209A9DA11f83cCf3E7398a753823F1` |
| Montra fee lane hook | `0x6b1216A40B65c83e9c9e18a562C446697B8cf8EC` |

The Exchange cut goes to the vault on chain today because the deployed `SackRounds` runtime hashes to the approved value (`0xd06a5646751ed834be03dccba849e842136fdef3fb9a114fcac39537d20772cd`); the app checks this before each review and the one-time helpers check it in the constructor. $SACK's Montra launch names the vault as its fee recipient.

### Live vault settings (25 December 2026)

| Setting | Value |
| --- | --- |
| `paused` | false |
| `round` / `pending` | 0 / 0 |
| `cap` | 20 HYPE |
| `tokenFloor` | 830,434.866456095256829 $SACK per HYPE |
| `basketFloor` | 0.306869919066935261 shares per HYPE |
| `tank` / `dailyFuel` | 0.5 HYPE / 1 HYPE per UTC day |
| `minPay` | 0.0005 shares |
| Totals | `totalBurned` 0, `totalShares` 0, `totalSpent` 0, `totalFuel` 0, `owedTotal` 0 |

No round has run yet. The dashboard ledger shows the first `collect()` of creator fees (about 0.03648 HYPE) and the vault balance waiting for the first hourly round.

## Compile and verify

```bash
node scripts/compile-seed.mjs       # recompiles the helpers and asserts the four shipped initcodes byte for byte
node scripts/compile-rounds.mjs     # compiles SackRounds.sol; writes production/SackRounds.json (create production/ first; not committed)
node scripts/verify-sack.mjs        # read-only: compares registry, factory, assets, claim mask and recipe on chain
npm test                            # typecheck, assets, rules, routes, exchange, atomic, initcode, feed
```

`compile-seed.mjs` compiles with Solidity 0.8.30 (`viaIR`, optimizer 100 runs, `evmVersion: paris`, metadata bytecode hash none) and asserts the compiled initcode matches `src/assembler.json` (NorthPole), `src/custom-init.json` (CustomPole), `src/buy-init.json` (CityBuy) and `src/exit-init.json` (CityExit). `npm test` runs it as part of the test suite.

`server/rounds.mjs` reads `production/SackRounds.json` for the vault ABI, so running the vault worker locally needs that file generated first (and the worker's own `vault.json`, `gas.key`, `official-sack.json` and ledger paths, which are operator-side files and not in this repository).

## Fork and rehearsal tests

`scripts/check-fork.mjs` runs the Exchange flows against a local Anvil fork of Elysium. Start Anvil with a public read-only upstream, then run the modes you want:

```bash
anvil --host 127.0.0.1 --port 18549 --fork-url https://rpc.montramarkets.xyz --chain-id 99901 --accounts 0 --hardfork cancun
node scripts/check-fork.mjs all
# modes: tokens, sack, seed, manual, mint, markets, sack-pool, batch
```

The fork run covers pool and basket buys and sales, split orders, Permit2 approvals, redeem, mint, harvest, prepare, HYPE-funded template creation, catalog creation and a held-assets launch.

`scripts/check-rounds.mjs` and `scripts/rehearse-launch.mjs` are development rehearsals that expect a local Anvil binary and the `production/` build files from the original development tree (not committed here). `check-rounds.mjs` exercises the vault with 5,003 synthetic holders, including one that rejects payment, small payouts carried forward, gas refills inside the purse and daily limit, and paused-only owner recovery. `rehearse-launch.mjs` runs the complete deployment, launch, trade, vault and payout plan on a private loopback fork.

## Notes

- The contracts are unaudited. The one-time helpers and the vault are experimental; use amounts you are comfortable with.
- The app checks the registry, factory and vault runtime on start and before reviews and refuses to send value if a reviewed address or the SACK recipe has changed.
- Approvals are always for the exact amount, never unlimited.
- Read-only simulation and receipt checks run before the UI treats an order as settled.
