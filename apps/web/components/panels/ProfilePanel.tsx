"use client";

import { IdCard, MessageCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { Avatar } from "@/components/Avatar";
import { Panel } from "@/components/Panel";
import { ApiError, api, type FriendState, type PublicProfile } from "@/lib/api";
import { FriendButton } from "@/components/city/Social";
import { useGame } from "@/lib/store";

export function ProfilePanel({ userId, onClose, onMessage }: { userId: string; onClose: () => void; onMessage?: (p: { userId: string; name: string }) => void }) {
  const [friend, setFriend] = useState<FriendState | null>(null);
  const { run, toast, busy, character } = useGame();
  const [data, setData] = useState<{ player: PublicProfile; blockedByMe: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setData(null);
    api
      .player(userId)
      .then(setData)
      .catch((e) => setError(e instanceof ApiError ? e.message : "Couldn't load this profile."));
    api
      .friendState(userId)
      .then((r) => setFriend(r.state))
      .catch(() => setFriend(null));
  }, [userId]);

  const p = data?.player;
  return (
    <Panel title={p?.name ?? "Resident"} subtitle="Public profile" icon={<IdCard size={20} />} onClose={onClose}>
      {error ? (
        <p className="error-text" role="alert">{error}</p>
      ) : !p ? (
        <div className="empty" role="status"><div className="spinner" />Loading…</div>
      ) : (
        <>
          <div style={{ display: "flex", gap: 14, alignItems: "center" }}>
            <Avatar appearance={p.appearance} outfit={p.outfit} size={60} title={p.name} />
            <dl className="kv" style={{ flex: 1 }}>
              <dt>Lives in</dt>
              <dd>{p.home}</dd>
              <dt>Resident since</dt>
              <dd>{p.memberSince}</dd>
            </dl>
          </div>
          <h3 className="section-title">Hustles</h3>
          <ul className="list">
            <li className="row"><span>🏗️ {p.titles.employee}</span></li>
            <li className="row"><span>💻 {p.titles.freelance}</span></li>
            <li className="row"><span>🍠 {p.titles.business}</span></li>
          </ul>
          {p.userId !== character.userId && (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
              {friend && <FriendButton userId={p.userId} name={p.name} state={friend} onChange={setFriend} />}
              {onMessage && !data!.blockedByMe && (
                <button className="btn small secondary" onClick={() => onMessage({ userId: p.userId, name: p.name })}>
                  <MessageCircle size={15} aria-hidden="true" /> Message
                </button>
              )}
            </div>
          )}
          {p.userId !== character.userId && (
            <>
              <h3 className="section-title">Safety</h3>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button
                  className="btn small secondary"
                  disabled={busy !== null}
                  onClick={async () => {
                    const r = await run("block", () => api.block(p.userId, !data!.blockedByMe));
                    if (r) {
                      setData({ ...data!, blockedByMe: !data!.blockedByMe });
                      toast("success", data!.blockedByMe ? `${p.name} unblocked.` : `${p.name} blocked. You won't see their chat.`);
                    }
                  }}
                >
                  {data!.blockedByMe ? "Unblock" : "Block"}
                </button>
                {(["harassment", "spam", "inappropriate"] as const).map((reason) => (
                  <button
                    key={reason}
                    className="btn small secondary"
                    disabled={busy !== null}
                    onClick={async () => {
                      const r = await run("report", () => api.report(p.userId, reason));
                      if (r) toast("success", r.message);
                    }}
                  >
                    Report {reason}
                  </button>
                ))}
              </div>
            </>
          )}
        </>
      )}
    </Panel>
  );
}
