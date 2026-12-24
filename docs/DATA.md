# Data and privacy

Ho Ho City is a playable website over public on-chain data, with an optional wallet connection for trading Montra tokens and composites. There is no account, no email, no analytics and no API key.

## What the site reads

| Source | Used for |
| --- | --- |
| `https://api.montramarkets.xyz` | token lists and details, candles and charts, trades, composite #44 and composites catalog, buyback data, stats |
| `https://rpc.montramarkets.xyz` | Elysium RPC: balances, quotes, simulations, receipts and event logs |
| `/api/np/state`, `/api/np/events`, `/api/np/replay`, `/api/np/boards`, `/api/np/wallet?w=`, `/api/np/stream` | the live feed: current SACK values, eligible events, replay of the last 24 hours, leaderboards, a wallet's own public events and the SSE stream |
| `/api/img` | logo proxy for image hosts that block cross-origin reads |
| `/v/<id>` and `/v/<id>.jpg` | public verdict cards, only when a visitor chooses to share one |
| `/sack-ledger.json`, `/official-sack.json` | read-only public snapshots used by the dashboard and the official-token badge |

## What is stored

| Place | What |
| --- | --- |
| Browser `localStorage` | `np.wallet` (a public address the visitor pastes to see their house and events), `np.name`, `np.char`, `np.vol`, `np.muted`, `np.low`, `np.ultra`, `np.exchange`, `np.cards`, `np.hunt.<day>` (gift hunt finds), `np.best.<id>` (local best scores), `np.homes.99901` (recent delivery transaction hashes), `np.starredMarkets`, `np.boot.*` (load timing), and `hoho.launch.<wallet>` (composites created from this browser list) |
| Browser Cache | The town model cache `hohocity-town` so a return visit opens faster |
| Feed server `np.db` (SQLite) | Public Elysium events for the six recipe tokens, Santa's Sack #44 composite activity and MONTRA buybacks: id, time, kind, token address and symbol, public wallet address, amount, USD value, transaction hash and extra public data. Events are kept for 14 days |
| Feed server memory | Short-lived caches of the current state, replay and leaderboards. No cookies, no accounts |
| Verdict cards | When a visitor chooses "Post on X", the renderer stores a public 1200x630 verdict card image and a short snapshot of that public address's SACK and basket balances at a recent block. Nothing is published unless the visitor presses the button. The renderer's rate limiter keeps a one-minute in-memory request count keyed by IP and never writes it |
| Vault and keepers | Wallet keys for the fee worker and harvest keeper live only on the operator's own server in private files. They are never in this repository and never sent to a browser |

The repository contains no database, no wallet keys and no user data. It ships the game source, contracts, feed server, build tools and curated screenshots and brand assets.

## Wallets and transactions

- Playing needs no wallet. A wallet is connected only when the visitor opens the SACK Exchange and chooses to trade or create.
- Every transaction is quoted and simulated first, then signed in the visitor's own wallet. Ho Ho City never holds visitor funds or keys.
- Approvals are exact amounts, never unlimited. Basket sales from ordinary wallets use the two-step one-time `CityExit` contract so no approval or balance is left behind.
- The public wallet address is used for balances, holdings, leaderboards and the visitor's own house in town. It is read from the chain and public Montra API; the feed stores public addresses only because chain events are public.
- No private key, seed phrase or signature is ever sent to the feed, the card renderer or any Ho Ho City server.

## The live feed and leaderboards

- `server/feed.mjs` reads Elysium logs and Montra's public API, keeps public events in `np.db` and streams them over SSE.
- A buy qualifies as a town announcement from $10; a sell can wake Krampus from $250. Every rule is in `src/game/sceneRules.ts` and checked by `npm test`.
- Leaderboards (burners, buyers, dumpers, holders) are aggregates of public chain events by public wallet address. They are never presented as identity.
- When the chain is quiet, the village replays the last 24 hours of real events, clearly labelled Replay.

## What is not done

- No accounts, emails, names or passwords.
- No cookies, analytics, ads or third-party trackers.
- No image uploads. Verdict cards are rendered by our own loopback worker from public balances; gift hunt progress, best scores and settings stay in the browser.
- No sale of data.

## Limits

- Charts, prices and USD estimates come from Montra's public API and public RPC; they can lag or be unavailable.
- The contracts are unaudited. The vault can be paused by its owner, who can withdraw everything except baskets already set aside for holders.
- The interface is a game and a trading front end, not financial advice. Always check the contract address before signing.
