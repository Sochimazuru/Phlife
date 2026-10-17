"use client";

// My Ads (rent an in-world billboard with game money; reviewed before it shows) and PH Gist (curated,
// fictional in-game notices: no real news, no scraping).
import { Megaphone, Newspaper } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { AD_MARKET, WORLD, adUrlProblem, billboardName, formatNaira } from "@phlife/shared";
import { Panel } from "@/components/Panel";
import { ApiError, api, newRequestId, type AdCampaignDTO } from "@/lib/api";
import { useGame } from "@/lib/store";

const STATUS: Record<string, string> = { pending: "Waiting for review", approved: "Running", rejected: "Not approved (refunded)", cancelled: "Cancelled (refunded)" };

export function AdsApp({ onClose, initialBoard }: { onClose: () => void; initialBoard?: number }) {
  const { character: c, setCharacter, toast } = useGame();
  const [mine, setMine] = useState<AdCampaignDTO[] | null>(null);
  const [board, setBoard] = useState(initialBoard ?? 0);
  const [title, setTitle] = useState("");
  const [line, setLine] = useState("");
  const [colour, setColour] = useState<string>(AD_MARKET.colours[0].id);
  const [url, setUrl] = useState("");
  const [days, setDays] = useState(1);
  const [reqId, setReqId] = useState(newRequestId);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(() => api.myAds().then((r) => setMine(r.campaigns)).catch(() => setMine([])), []);
  useEffect(() => {
    void load();
  }, [load]);
  const cost = AD_MARKET.perDay * days;
  const col = AD_MARKET.colours.find((x) => x.id === colour)!;
  const urlProblem = url.trim() ? adUrlProblem(url.trim()) : null;
  const now = Date.now();
  const running = (a: AdCampaignDTO) => a.status === "approved" && a.endsAt && Date.parse(a.endsAt) > now;

  async function submit() {
    setBusy(true);
    setErr(null);
    try {
      const r = await api.createAd({ board, title: title.trim(), line: line.trim(), colour, url: url.trim() || undefined, days, requestId: reqId });
      setCharacter(r.character);
      toast("success", r.duplicate ? "Already sent." : `Sent for review. ${formatNaira(r.campaign.cost)} paid; refunded if it isn't approved.`);
      setTitle("");
      setLine("");
      setUrl("");
      setReqId(newRequestId());
      void load();
    } catch (e) {
      setErr(e instanceof ApiError ? e.message.replace(/^[a-z.]+: /, "") : "Couldn't send your ad.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel title="My Ads" subtitle="Rent a billboard in the city (game money)" icon={<Megaphone size={20} />} tone="#c026d3" onClose={onClose}>
      <div className="ad-preview" style={{ background: `linear-gradient(120deg, ${col.bg[0]}, ${col.bg[1]})` }} aria-label="Preview">
        <small style={{ color: col.accent }}>{billboardName(board)}</small>
        <b>{title || "YOUR TITLE"}</b>
        <span>{line || "One short line about your hustle"}</span>
      </div>
      <div className="field">
        <label htmlFor="ad-board">Billboard</label>
        <select id="ad-board" className="input" value={board} onChange={(e) => setBoard(Number(e.target.value))}>
          {WORLD.billboards.map((_, i) => (
            <option key={i} value={i}>
              {billboardName(i)}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor="ad-title">Title</label>
        <input id="ad-title" className="input" maxLength={28} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. TONYE PHONES" />
      </div>
      <div className="field">
        <label htmlFor="ad-line">Line</label>
        <input id="ad-line" className="input" maxLength={60} value={line} onChange={(e) => setLine(e.target.value)} placeholder="Repairs while you wait • Garden Avenue" />
      </div>
      <div className="field">
        <span className="label">Colour</span>
        <div className="chips" role="radiogroup" aria-label="Colour">
          {AD_MARKET.colours.map((x) => (
            <button key={x.id} className="chip swatch-chip" role="radio" aria-checked={colour === x.id} aria-label={x.id} onClick={() => setColour(x.id)} style={{ background: `linear-gradient(120deg, ${x.bg[0]}, ${x.bg[1]})` }} />
          ))}
        </div>
      </div>
      <div className="field">
        <label htmlFor="ad-url">Link (optional)</label>
        <input id="ad-url" className="input" type="url" inputMode="url" maxLength={200} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" />
        <span className="hint" role={urlProblem ? "alert" : undefined} style={urlProblem ? { color: "var(--danger)" } : undefined}>
          {urlProblem ?? "https only. Players see the address before they leave PHLife."}
        </span>
      </div>
      <div className="field">
        <label htmlFor="ad-days">Days</label>
        <input id="ad-days" type="range" min={1} max={AD_MARKET.maxDays} value={days} onChange={(e) => setDays(Number(e.target.value))} />
        <span className="hint num">
          {days} day{days === 1 ? "" : "s"} · {formatNaira(cost)} game money · you have {formatNaira(c.cash)}
        </span>
      </div>
      {err && (
        <p className="error-text" role="alert">
          {err}
        </p>
      )}
      <button className="btn block" disabled={busy || title.trim().length < 2 || line.trim().length < 2 || !!urlProblem || c.cash < cost} onClick={submit}>
        {c.cash < cost ? `You need ${formatNaira(cost - c.cash)} more` : busy ? "Sending…" : `Pay ${formatNaira(cost)} and send for review`}
      </button>
      <p className="hint">Every ad is checked by the PHLife team before it goes up. In-game only: this isn&apos;t real advertising.</p>

      <h3 className="section-title">Your campaigns</h3>
      {mine === null ? (
        <p className="hint">Loading…</p>
      ) : mine.length === 0 ? (
        <p className="empty">No campaigns yet.</p>
      ) : (
        <ul className="list">
          {mine.map((a) => (
            <li key={a.id} className="row">
              <div className="row-main">
                <b>{a.title}</b>
                <small>
                  {billboardName(a.board)} · {running(a) ? `Running until ${new Date(a.endsAt!).toLocaleDateString("en-NG", { day: "numeric", month: "short" })}` : a.status === "approved" ? "Finished" : STATUS[a.status]}
                  {a.reviewNote ? ` · ${a.reviewNote}` : ""}
                </small>
              </div>
              {a.status === "pending" && (
                <button
                  className="btn small secondary"
                  onClick={async () => {
                    try {
                      const r = await api.cancelAd(a.id);
                      setCharacter(r.character);
                      toast("success", "Cancelled and refunded.");
                      void load();
                    } catch (e) {
                      toast("error", e instanceof ApiError ? e.message : "Couldn't cancel.");
                    }
                  }}
                >
                  Cancel
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

/** Curated, fictional in-game notices. Rotates daily (WAT) from an authored list; nothing is fetched. */
const GIST = [
  { tag: "Events", title: "Live show at Creek Arena, every hour", body: "The first 25 minutes of each hour. Tickets at the door, game money only." },
  { tag: "Notice", title: "Keep the drains clear", body: "The Community Council reminds residents: no dumping in the gutters. Clean drains, no flood." },
  { tag: "Jobs", title: "Riverline Logistics is hiring", body: "Loaders and checkers wanted at the Amadi yard. Shifts pay more as you rank up." },
  { tag: "Food", title: "Bole season at Mama Ibiere's", body: "Roasted plantain, fish and pepper sauce on Garden Avenue (fictional menu)." },
  { tag: "Travel", title: "PH Live Air: PHC to Lagos and Abuja", body: "Book in the Flights app. Lagos and Abuja are arrival scenes for now." },
  { tag: "Campus", title: "Library hours extended", body: "Study sessions raise your Study skill. Tutoring jobs pay per session." },
  { tag: "Community", title: "Council elections run weekly", body: "Stand or vote at the Community Hall. The chair sets one policy for the week." },
  { tag: "Safety", title: "Never share your PIN", body: "PHLife staff will never ask for your password or wallet PIN. Report anyone who does." },
  { tag: "Nightlife", title: "Dance-off at Pulse Lounge", body: "Every evening in Rumuola. Keep the beat, win a small prize." },
];

export function GistApp({ onClose, serverOffsetMs }: { onClose: () => void; serverOffsetMs: number }) {
  const day = Math.floor((Date.now() + serverOffsetMs + 3600_000) / 86_400_000);
  const items = GIST.map((g, i) => ({ ...g, k: (i + day) % GIST.length })).sort((a, b) => a.k - b.k);
  return (
    <Panel title="PH Gist" subtitle="What's happening in the game today" icon={<Newspaper size={20} />} tone="#b45309" onClose={onClose}>
      <p className="hint">In-game notices about the fictional PHLife city. Not real news.</p>
      <ul className="gist-list">
        {items.map((g) => (
          <li key={g.title} className="gist-item">
            <small>{g.tag}</small>
            <b>{g.title}</b>
            <p>{g.body}</p>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
