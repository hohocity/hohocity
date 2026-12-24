// The HUD over the village: brand and status, the SACK card, the post office (live feed), Santa's caption, and the
// drawers: what's in the sack, the Nice and Naughty lists, your house, and what every scene means.
import { useEffect, useMemo, useRef, useState } from "react";
import { amount, copy, get, set, short, usd, useStore, type Ev } from "../data";
import { applyVolume, startAudio } from "../audio/voice";
import { lineFor } from "../scene/Director";
import { imgUrl } from "../scene/Tree";
import { connect } from "../wallet";
import { recordClip } from "./clip";

const XMAS = Date.UTC(2026, 11, 25, 0, 0, 0);

function useNow(ms = 1000) {
  const [n, setN] = useState(Date.now());
  useEffect(() => { const i = setInterval(() => setN(Date.now()), ms); return () => clearInterval(i); }, [ms]);
  return n;
}
const ago = (t: number, now: number) => {
  const s = Math.max(0, Math.round((now - t) / 1000));
  return s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m` : `${Math.floor(s / 3600)}h`;
};

function Intro({ onEnter }: { onEnter: () => void }) {
  const st = useStore((s) => s.state);
  const n = st?.legs.filter((l) => !l.reward).length ?? 13;
  return (
    <div className="intro" role="dialog" aria-labelledby="intro-title">
      <div className="intro-inner">
        <p className="label">A Montra composite · live on chain</p>
        <h1 id="intro-title" className="intro-title">HO HO <span className="accent">HOLD</span></h1>
        <p className="intro-lede">
          Santa's Sack holds {n} Montra tokens that pay their holders, and collects those rewards for everyone inside.
          This is its village: every burn, buy, dump and reward of those tokens plays out here as it happens.
        </p>
        <div className="intro-row">
          <button className="btn-gold" onClick={onEnter}>Enter the North Pole</button>
          <span className="dim small">Sound on. Santa reads wallets out loud.</span>
        </div>
      </div>
    </div>
  );
}

function Countdown() {
  const now = useNow(1000);
  const d = Math.max(0, XMAS - now);
  const days = Math.floor(d / 864e5), h = Math.floor((d % 864e5) / 36e5), m = Math.floor((d % 36e5) / 6e4);
  return <span className="mono count" title="Until 25 December, 00:00 UTC">{d ? `${days}d ${String(h).padStart(2, "0")}h ${String(m).padStart(2, "0")}m to Christmas` : "Merry Christmas"}</span>;
}

function TopBar() {
  const live = useStore((s) => s.live), replaying = useStore((s) => s.replaying), online = useStore((s) => s.online);
  const muted = useStore((s) => s.muted), vol = useStore((s) => s.volume), follow = useStore((s) => s.follow), low = useStore((s) => s.lowGfx);
  return (
    <header className="top">
      <div className="brand">
        <span className="wordmark">HO HO <i>HOLD</i></span>
        <span className={"pill " + (!online ? "off" : replaying ? "replay" : live ? "live" : "")}>
          <span className="dot" />{!online ? "Offline" : replaying ? "Replay · last 24 h" : "Live"}
        </span>
      </div>
      <div className="controls">
        <Countdown />
        <button className="btn-ghost" aria-pressed={!muted} onClick={() => { set({ muted: !muted }); localStorage.setItem("np.muted", !muted ? "1" : "0"); applyVolume(); }}>
          {muted ? "Sound off" : "Sound on"}
        </button>
        <label className="vol"><span className="sr">Volume</span>
          <input type="range" min={0} max={1} step={0.05} value={vol} onChange={(e) => { set({ volume: +e.target.value }); localStorage.setItem("np.vol", e.target.value); applyVolume(); }} />
        </label>
        <button className="btn-ghost" aria-pressed={follow} onClick={() => set({ follow: !follow })}>{follow ? "Following the action" : "Free camera"}</button>
        <button className="btn-ghost" aria-pressed={low} onClick={() => { set({ lowGfx: !low }); localStorage.setItem("np.low", !low ? "1" : "0"); }}>{low ? "Low graphics" : "Full graphics"}</button>
      </div>
    </header>
  );
}

function SackCard() {
  const st=useStore(s=>s.state);
  return <section className="card sack"><h2>Santa’s Sack</h2>
    <p>{usd(st?.sack?.value?.usd??st?.ambient.recipeUsd,2)} per share</p>
    <a href="/?market">Open SACK Exchange</a>
  </section>;
}

const KIND_LABEL: Record<string, string> = {
  burn: "Burn", buyback: "Buyback burn", buy: "Buy", sell: "Sell", reward: "Reward", mint: "Mint", redeem: "Redeem", harvest: "Harvest",
  harvest_leg: "Collected", arb: "Arbitrage", holder: "New holder", pool_buy: "Pool buy", pool_sell: "Pool sell", create: "Created", lp_add: "Liquidity", lp_remove: "Liquidity",
};
function Feed() {
  const feed = useStore((s) => s.feed);
  const now = useNow(5000);
  return (
    <section className="card feed" aria-labelledby="feed-h">
      <div className="head"><h2 id="feed-h" className="label">The post office</h2><span className="dim small">Letters from the chain</span></div>
      <ol className="letters">
        {feed.slice(0, 30).map((e) => (
          <li key={(e.replay ? "r" : "") + e.id + ":" + e.t} className={"letter k-" + e.kind}>
            <span className="kind mono">{KIND_LABEL[e.kind] ?? e.kind}{e.replay && <em> · Replay</em>}</span>
            <span className="txt">{lineFor(e).text}</span>
            <span className="meta mono">
              {ago(e.t, now)} ago{e.tx && <> · <button className="link" onClick={() => copy(e.tx!)} title="Copy the transaction hash">tx {e.tx.slice(0, 8)}</button></>}
            </span>
          </li>
        ))}
        {!feed.length && <li className="letter"><span className="txt dim">Waiting for the first letter from the chain.</span></li>}
      </ol>
    </section>
  );
}

function Caption() {
  const c = useStore((s) => s.caption);
  const now = useNow(500);
  if (!c || now - c.at > 7000) return null;
  return (
    <div className={"caption who-" + c.who} role="status" aria-live="polite">
      <span className="who label">{c.who === "santa" ? "Santa" : c.who === "krampus" ? "Krampus" : "An elf"}{c.ev.replay ? " · Replay" : ""}</span>
      <span className="say">{c.text}</span>
    </div>
  );
}

function Basket() {
  const st = useStore((s) => s.state);
  const legs = (st?.legs ?? []).filter((l) => !l.reward).sort((a, b) => b.w - a.w);
  return (
    <div className="drawer-body">
      <p className="lede">Thirteen tokens, pinned by address. Twelve pay their holders; the sack collects those rewards with a harvest that anyone can call. MONTRA is the house token: its buybacks feed the furnace.</p>
      <table className="basket">
        <thead><tr><th>Token</th><th className="r">Weight</th><th className="r">Price</th><th className="r">Mcap</th><th className="r">Holders</th><th className="r">24 h</th><th>Pays</th></tr></thead>
        <tbody>
          {legs.map((l) => (
            <tr key={l.a}>
              <td><span className="tok">{l.img && <img src={imgUrl(l.img)} alt="" width={22} height={22} loading="lazy" />}<b>{l.s}</b><button className="link mono" onClick={() => copy(l.a)} title="Copy the contract address">{short(l.a)}</button></span></td>
              <td className="r mono">{l.w}%</td>
              <td className="r mono">{l.priceUsd ? "$" + l.priceUsd.toPrecision(3) : "–"}</td>
              <td className="r mono">{usd(l.mcapUsd)}</td>
              <td className="r mono">{l.holders?.toLocaleString("en-US") ?? "–"}</td>
              <td className={"r mono " + ((l.change24hPct ?? 0) >= 0 ? "pos" : "neg")}>{l.change24hPct != null ? (l.change24hPct >= 0 ? "+" : "") + l.change24hPct.toFixed(1) + "%" : "–"}</td>
              <td className="small">{l.claim ? `${((l.feePips ?? 0) / 1e4).toFixed(2)}% fee · in ${l.quote?.s ?? "HYPE"}` : "House token"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Boards() {
  const b = useStore((s) => s.boards);
  const list = (title: string, rows: { wallet: string; usd: number; n: number }[], hint: string) => (
    <div className="board">
      <h3 className="label">{title}</h3>
      <ol>
        {rows.slice(0, 10).map((r, i) => (
          <li key={r.wallet}><span className="mono rank">{i + 1}</span><button className="link mono" onClick={() => copy(r.wallet)}>{short(r.wallet)}</button><span className="mono r">{usd(r.usd)}</span><span className="dim small">{r.n}×</span></li>
        ))}
        {!rows.length && <li className="dim small">{hint}</li>}
      </ol>
    </div>
  );
  return (
    <div className="drawer-body boards">
      <p className="lede">The last seven days of the sack's tokens, from the chain and Montra's trade history.</p>
      <div className="lists">
        <div>
          <h2 className="list-h">The Nice List</h2>
          {list("Biggest burners", b?.burners ?? [], "No burns this week yet.")}
          {list("Biggest buyers", b?.buyers ?? [], "No buys yet.")}
          {b?.holders?.length ? (
            <div className="board"><h3 className="label">Biggest SACK holders</h3><ol>{b.holders.slice(0, 10).map((h, i) => <li key={h.address}><span className="mono rank">{i + 1}</span><button className="link mono" onClick={() => copy(h.address)}>{short(h.address)}</button><span className="mono r">{h.pct.toFixed(2)}%</span></li>)}</ol></div>
          ) : null}
        </div>
        <div>
          <h2 className="list-h naughty">The Naughty List</h2>
          {list("Biggest dumpers", b?.dumpers ?? [], "Nobody dumped this week.")}
        </div>
      </div>
    </div>
  );
}

function House() {
  const wallet = useStore((s) => s.wallet);
  const [v, setV] = useState(wallet ?? "");
  const [err, setErr] = useState<string | null>(null);
  const [mine, setMine] = useState<{ events: Ev[]; holder: { balance: string; pct: number } | null } | null>(null);
  useEffect(() => {
    if (!wallet) return;
    import("../data").then(({ FEED }) => fetch(`${FEED}/wallet?w=${wallet}`).then((r) => r.json()).then(setMine).catch(() => {}));
  }, [wallet]);
  const save = (w: string) => {
    if (!/^0x[0-9a-fA-F]{40}$/.test(w)) { setErr("That is not a wallet address: 0x and 40 characters."); return; }
    setErr(null); localStorage.setItem("np.wallet", w.toLowerCase()); set({ wallet: w.toLowerCase() });
  };
  return (
    <div className="drawer-body">
      <p className="lede">Your house is on holder hill. Hold SACK and its windows light up; Santa greets you by your address.</p>
      <form className="walletform" onSubmit={(e) => { e.preventDefault(); save(v.trim()); }}>
        <label className="field wide"><span className="label">Wallet address</span>
          <input value={v} onChange={(e) => setV(e.target.value)} placeholder="0x…" spellCheck={false} autoComplete="off" />
        </label>
        <button className="btn-gold" type="submit">Find my house</button>
        <button className="btn-ghost" type="button" onClick={async () => { try { const a = await connect(); setV(a); save(a); } catch (e) { setErr((e as Error).message); } }}>Connect wallet</button>
      </form>
      {err && <p className="note neg" role="alert">{err}</p>}
      {wallet && mine && (
        <div className="mine">
          <p><b className="mono">{short(wallet)}</b> {mine.holder ? <>holds <b className="mono">{amount(Number(mine.holder.balance) / 1e18)} SACK</b> ({mine.holder.pct.toFixed(2)}%). Your windows are lit.</> : <>holds no SACK yet. Your house waits on the hill with the lights off.</>}</p>
          <h3 className="label">Your week in the village</h3>
          <ol className="letters">
            {mine.events.slice(0, 12).map((e) => <li key={e.id} className="letter"><span className="kind mono">{KIND_LABEL[e.kind] ?? e.kind}</span><span className="txt">{lineFor(e).text}</span></li>)}
            {!mine.events.length && <li className="dim small">No burns, buys or sells of the sack's tokens from this wallet in the last seven days.</li>}
          </ol>
        </div>
      )}
    </div>
  );
}

function Legend() {
  const rows: [string, string][] = [
    ["Mine cart into the furnace", "A burn of any token in the sack: a transfer to the dead or zero address."],
    ["Santa at the furnace", "Montra's own buyback burning MONTRA."],
    ["The sleigh", "A buy of a token in the sack, from Montra's trade history. Bigger buys, bigger gifts."],
    ["Krampus", "A sell. He takes a present from under the tree."],
    ["The toy factory", "SACK minted: a gift rolls off the conveyor."],
    ["A present opened", "SACK redeemed for the tokens inside."],
    ["The bell and falling presents", "A harvest: every token's rewards collected into the sack."],
    ["Gold coins on an ornament", "That token just paid its holders (RewardsDistributed on chain)."],
    ["The brass scale", "The SACK pool's price against what a share holds. An elf levels it when someone arbitrages."],
    ["Lights on the tree", "One per SACK holder. Ornaments: the tokens inside, sized by weight."],
    ["Snow and aurora", "Snow is the basket's 24 h volume; the aurora is its 24 h change, green up and amber down."],
  ];
  return (
    <div className="drawer-body">
      <p className="lede">Nothing here is decoration. Each scene is a real event, and each piece of weather is a real number. When the chain is quiet the village replays the last 24 hours, marked Replay.</p>
      <dl className="legend">{rows.map(([a, b]) => <div key={a}><dt>{a}</dt><dd>{b}</dd></div>)}</dl>
    </div>
  );
}

const PANELS: Record<string, { title: string; body: () => React.ReactElement }> = {
  basket: { title: "What's in the sack", body: Basket },
  lists: { title: "Nice and Naughty", body: Boards },
  house: { title: "My house", body: House },
  legend: { title: "What every scene means", body: Legend },
};

function Dock() {
  const panel = useStore((s) => s.panel);
  const [clip, setClip] = useState<string | null>(null);
  return (
    <nav className="dock" aria-label="Village">
      {Object.entries(PANELS).map(([k, p]) => (
        <button key={k} className={"dock-btn" + (panel === k ? " on" : "")} aria-expanded={panel === k} onClick={() => set({ panel: panel === k ? null : k })}>{p.title}</button>
      ))}
      <button className="dock-btn" disabled={!!clip} onClick={async () => { setClip("Recording 10 s…"); try { await recordClip(10); setClip(null); } catch (e) { setClip((e as Error).message); setTimeout(() => setClip(null), 4000); } }}>{clip ?? "Record a 10 s clip"}</button>
    </nav>
  );
}

function Drawer() {
  const panel = useStore((s) => s.panel);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!panel) return;
    ref.current?.querySelector<HTMLElement>("button, input")?.focus();
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") set({ panel: null }); };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [panel]);
  if (!panel) return null;
  const P = PANELS[panel];
  const Body = P.body;
  return (
    <aside className="drawer" ref={ref} aria-labelledby="drawer-h">
      <div className="drawer-head"><h2 id="drawer-h" className="drawer-title">{P.title}</h2><button className="btn-ghost" onClick={() => set({ panel: null })}>Close</button></div>
      <Body />
    </aside>
  );
}

export function Hud() {
  const [entered, setEntered] = useState(() => new URLSearchParams(location.search).has("enter"));
  const greet = useMemo(() => () => {}, []);
  return (
    <>
      <TopBar />
      <div className="side left"><SackCard /></div>
      <div className="side right"><Feed /></div>
      <Caption />
      <Dock />
      <Drawer />
      {!entered && <Intro onEnter={() => { startAudio(); setEntered(true); greet(); }} />}
      <footer className="foot small dim">A fan-made entry for the Montra Composites Competition. Not financial advice. Data: Montra API and Elysium RPC.</footer>
    </>
  );
}
export { get };
