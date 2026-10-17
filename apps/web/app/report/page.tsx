"use client";

// Public "Report a problem or security issue" form. No sign-in needed. Never ask for passwords, PINs or
// payment details; reports are stored privately and reviewed by authorised PHLife staff only.
import { useEffect, useRef, useState, type FormEvent } from "react";
import { REPORT_CATEGORIES, SUPPORT_EMAIL } from "@phlife/shared";
import { ApiError, api } from "@/lib/api";

const LIMITS = { title: 120, description: 4000, steps: 4000, username: 40, email: 254 };

export default function ReportPage() {
  const opened = useRef(Date.now());
  const [category, setCategory] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [steps, setSteps] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [includeDevice, setIncludeDevice] = useState(false);
  const [website, setWebsite] = useState(""); // honeypot
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [device, setDevice] = useState("");
  useEffect(() => {
    setDevice(`${navigator.userAgent.slice(0, 220)} · ${window.screen.width}×${window.screen.height}`);
    const c = new URLSearchParams(location.search).get("category");
    if (c && REPORT_CATEGORIES.some((x) => x.id === c)) setCategory(c);
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!category) return setError("Choose a category.");
    if (title.trim().length < 4) return setError("Add a short title (at least 4 characters).");
    if (description.trim().length < 10) return setError("Tell us what happened (at least 10 characters).");
    setBusy(true);
    try {
      const r = await api.publicReport({
        category,
        title: title.trim(),
        description: description.trim(),
        ...(steps.trim() ? { steps: steps.trim() } : {}),
        ...(username.trim() ? { username: username.trim() } : {}),
        ...(email.trim() ? { email: email.trim() } : {}),
        ...(includeDevice ? { device } : {}),
        ...(website ? { website } : {}),
        elapsedMs: Date.now() - opened.current,
      });
      setDone(r.reference);
    } catch (err) {
      setError(err instanceof ApiError ? err.message.replace(/^[a-zA-Z.]+: /, "") : "Couldn't send your report. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  if (done)
    return (
      <main className="entry">
        <section className="entry-card auth-card report-card" aria-live="polite">
          <h1 className="auth-title">Thank you, report received</h1>
          <p>
            Your reference is <b className="num">{done}</b>. Keep it if you want to follow up by email.
          </p>
          <p className="hint">
            {category === "security" ? "Security reports are only seen by authorised PHLife staff. Please don't share details publicly while we look into it. " : ""}
            We read every report but can&apos;t promise a reply time. To add details, email <a href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(`Report ${done}`)}`}>{SUPPORT_EMAIL}</a> with your reference.
          </p>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <a className="btn" href="/play">
              Back to PHLife
            </a>
            <button
              className="btn secondary"
              onClick={() => {
                setDone(null);
                setTitle("");
                setDescription("");
                setSteps("");
                opened.current = Date.now();
              }}
            >
              Send another
            </button>
          </div>
        </section>
      </main>
    );

  return (
    <main className="entry">
      <section className="entry-card auth-card report-card" aria-labelledby="report-h">
        <h1 className="auth-title" id="report-h">
          Report a problem or security issue
        </h1>
        <p className="hint">No sign-in needed. Reports are private and reviewed by the PHLife team.</p>
        <p className="notice" role="note">
          Don&apos;t include passwords, PINs, card numbers or other secrets. PHLife staff will never ask for them.
        </p>
        <form className="auth-form" onSubmit={submit} noValidate>
          <fieldset className="field report-cats">
            <legend>Category</legend>
            {REPORT_CATEGORIES.map((c) => (
              <label key={c.id} className="report-cat">
                <input type="radio" name="category" value={c.id} checked={category === c.id} onChange={() => setCategory(c.id)} />
                <span>
                  <b>{c.label}</b>
                  <small>{c.hint}</small>
                </span>
              </label>
            ))}
          </fieldset>
          <div className="field">
            <label htmlFor="r-title">Short title</label>
            <input id="r-title" maxLength={LIMITS.title} value={title} onChange={(e) => setTitle(e.target.value)} required />
          </div>
          <div className="field">
            <label htmlFor="r-desc">What happened?</label>
            <textarea id="r-desc" className="input" rows={5} maxLength={LIMITS.description} value={description} onChange={(e) => setDescription(e.target.value)} required />
            <span className="hint num">{description.length}/{LIMITS.description}</span>
          </div>
          <div className="field">
            <label htmlFor="r-steps">Steps to reproduce or other details (optional)</label>
            <textarea id="r-steps" className="input" rows={4} maxLength={LIMITS.steps} value={steps} onChange={(e) => setSteps(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="r-user">Your PHLife username (optional)</label>
            <input id="r-user" maxLength={LIMITS.username} autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="r-email">Email for a reply (optional)</label>
            <input id="r-email" type="email" maxLength={LIMITS.email} autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            <span className="hint">Only used to reply about this report.</span>
          </div>
          <label className="report-device">
            <input type="checkbox" checked={includeDevice} onChange={(e) => setIncludeDevice(e.target.checked)} />
            <span>
              Include my browser and screen size
              <small>{device || "…"}</small>
            </span>
          </label>
          {/* Honeypot: hidden from people and assistive technology; bots fill it in. */}
          <div aria-hidden="true" style={{ position: "absolute", left: "-10000px", width: 1, height: 1, overflow: "hidden" }}>
            <label htmlFor="r-website">Website</label>
            <input id="r-website" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
          </div>
          {error && (
            <p className="error-text" role="alert">
              {error}
            </p>
          )}
          <button className="btn block" type="submit" disabled={busy}>
            {busy ? "Sending…" : "Send report"}
          </button>
        </form>
        <p className="hint">
          Prefer email? Write to <a href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent("PHLife report")}`}>{SUPPORT_EMAIL}</a>. See also our <a href="/legal/privacy">privacy notice</a>.
        </p>
      </section>
    </main>
  );
}
