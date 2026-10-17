"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { MapPin } from "lucide-react";
import { ApiError, api, type SharePreview } from "@/lib/api";

/** Public preview of a "meet me" link. Shows only what the sender chose to share; text is rendered as text. */
export default function MeetPage() {
  const { token } = useParams<{ token: string }>();
  const [share, setShare] = useState<SharePreview | null>(null);
  const [state, setState] = useState<"loading" | "ok" | "gone" | "error">("loading");

  useEffect(() => {
    api
      .resolveShare(token)
      .then((r) => {
        setShare(r.share);
        setState("ok");
      })
      .catch((e) => setState(e instanceof ApiError && e.status === 404 ? "gone" : "error"));
  }, [token]);

  const open = () => {
    // Remember the link through login/sign-up; /play picks it up and offers the route.
    try {
      sessionStorage.setItem("phlife.share", token);
    } catch {
      /* private mode: the query string still carries it */
    }
    location.assign(`/play?share=${encodeURIComponent(token)}`);
  };

  return (
    <main className="loading-screen">
      <div className="card" style={{ maxWidth: 420, width: "calc(100% - 32px)", textAlign: "left" }}>
        <p className="hint" style={{ margin: 0 }}>
          PHLife · fictional Port Harcourt
        </p>
        {state === "loading" && <p role="status">Loading the meeting point…</p>}
        {state === "gone" && (
          <>
            <h1 style={{ fontSize: 22 }}>This link has expired</h1>
            <p>It was turned off or ran out of time. Ask your friend for a new one.</p>
            <a className="btn" href="/">
              Go to PHLife
            </a>
          </>
        )}
        {state === "error" && (
          <>
            <h1 style={{ fontSize: 22 }}>Couldn't load this link</h1>
            <button className="btn" onClick={() => location.reload()}>
              Try again
            </button>
          </>
        )}
        {state === "ok" && share && (
          <>
            <h1 style={{ fontSize: 22, display: "flex", gap: 8, alignItems: "center" }}>
              <MapPin size={22} aria-hidden="true" /> {share.label}
            </h1>
            <p>
              <b>{share.sender}</b> wants to meet you here in PHLife.
            </p>
            {share.message && <blockquote style={{ margin: "8px 0", paddingLeft: 10, borderLeft: "3px solid var(--line-strong)" }}>{share.message}</blockquote>}
            <p className="hint">Link valid until {new Date(share.expiresAt).toLocaleString()}.</p>
            <button className="btn block" onClick={open}>
              Open in PHLife
            </button>
            <p className="hint">You'll need to log in or create a character first. This is a game location, not a real-world address.</p>
          </>
        )}
      </div>
    </main>
  );
}
