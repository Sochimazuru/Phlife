"use client";

import { useCallback, useEffect, useState } from "react";
import { Link2, Share2, X } from "lucide-react";
import { api } from "@/lib/api";
import { useGame } from "@/lib/store";
import { trackUi } from "@/lib/analytics";

type Mine = Awaited<ReturnType<typeof api.shares>>["shares"][number];

const linkFor = (token: string) => `${location.origin}/meet/${token}`;

/** Hand a link to the OS share sheet when there is one; otherwise copy it. Returns what happened. */
async function handOff(url: string, label: string): Promise<"shared" | "copied" | "shown"> {
  try {
    if (navigator.share) {
      await navigator.share({ title: "Meet me in PHLife", text: `Meet me at ${label} in PHLife`, url });
      return "shared";
    }
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") return "shown";
  }
  try {
    await navigator.clipboard.writeText(url);
    return "copied";
  } catch {
    return "shown";
  }
}

/**
 * "Meet me here" links: share a public place, or a one-off snapshot of where you're standing outside.
 * Links expire, can be revoked, never track you live and never reveal a home.
 */
export function ShareBox({ placeId, placeName, outside }: { placeId: string | null; placeName: string | null; outside: boolean }) {
  const { toast, run, busy } = useGame();
  const [hours, setHours] = useState(24);
  const [message, setMessage] = useState("");
  const [last, setLast] = useState<{ url: string; label: string } | null>(null);
  const [mine, setMine] = useState<Mine[]>([]);
  const [open, setOpen] = useState(false);
  const load = useCallback(() => api.shares().then((r) => setMine(r.shares)).catch(() => undefined), []);
  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  const create = async (kind: "place" | "position") => {
    const r = await run("share", () => api.createShare({ kind, placeId: kind === "place" ? (placeId ?? undefined) : undefined, message: message.trim() || undefined, hours }));
    if (!r) return;
    trackUi("share.created", { kind });
    const url = linkFor(r.token);
    setLast({ url, label: r.label });
    const how = await handOff(url, r.label);
    toast("success", how === "copied" ? "Link copied." : how === "shared" ? "Link shared." : "Link ready below.");
    void load();
  };
  const revoke = async (token: string) => {
    const r = await run("revoke", () => api.revokeShare(token));
    if (r) toast("info", "Link turned off.");
    void load();
  };

  if (!open)
    return (
      <button className="btn small secondary" onClick={() => setOpen(true)} style={{ marginTop: 8 }}>
        <Share2 size={15} aria-hidden="true" /> Share a meeting point
      </button>
    );
  return (
    <section className="card" style={{ marginTop: 8 }} aria-label="Share a meeting point">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <h3 className="section-title" style={{ margin: 0 }}>
          Share a meeting point
        </h3>
        <button className="icon-btn" aria-label="Close sharing" onClick={() => setOpen(false)}>
          <X size={16} />
        </button>
      </div>
      <p className="hint">Anyone with the link sees the place, your message and your character name until it expires or you turn it off. It never follows you around.</p>
      <div className="field">
        <label htmlFor="share-msg">Message (optional)</label>
        <input id="share-msg" value={message} onChange={(e) => setMessage(e.target.value)} maxLength={120} placeholder="Come through, I dey here" />
      </div>
      <div className="field">
        <label htmlFor="share-hours">Link lasts</label>
        <select id="share-hours" value={hours} onChange={(e) => setHours(Number(e.target.value))}>
          <option value={1}>1 hour</option>
          <option value={6}>6 hours</option>
          <option value={24}>1 day</option>
          <option value={72}>3 days</option>
        </select>
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button className="btn small" disabled={!placeId || busy === "share"} onClick={() => create("place")}>
          {placeName ? `Share ${placeName}` : "Pick a public place first"}
        </button>
        <button className="btn small secondary" disabled={!outside || busy === "share"} onClick={() => create("position")} title={outside ? undefined : "Step outside first"}>
          Share where I'm standing
        </button>
      </div>
      {last && (
        <div className="field" style={{ marginTop: 8 }}>
          <label htmlFor="share-url">Your link</label>
          <input id="share-url" readOnly value={last.url} onFocus={(e) => e.currentTarget.select()} />
        </div>
      )}
      {mine.length > 0 && (
        <>
          <h4 className="section-title">Your links</h4>
          <ul className="list">
            {mine.map((s) => {
              const live = !s.revoked && new Date(s.expiresAt).getTime() > Date.now();
              return (
                <li key={s.token} className="row">
                  <div className="row-main">
                    <b>
                      <Link2 size={13} aria-hidden="true" /> {s.label}
                    </b>
                    <small>{live ? `until ${new Date(s.expiresAt).toLocaleString()}` : s.revoked ? "turned off" : "expired"}</small>
                  </div>
                  {live && (
                    <span style={{ display: "flex", gap: 6 }}>
                      <button className="btn small secondary" onClick={() => handOff(linkFor(s.token), s.label).then((h) => toast("success", h === "copied" ? "Link copied." : "Link ready."))}>
                        Copy
                      </button>
                      <button className="btn small secondary" disabled={busy === "revoke"} onClick={() => revoke(s.token)}>
                        Turn off
                      </button>
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
