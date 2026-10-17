"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ApiError, api } from "@/lib/api";

/** Landing page for a one-time password reset link (/reset?token=…). */
export default function ResetPage() {
  const router = useRouter();
  const [token, setToken] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const t = new URLSearchParams(location.search).get("token");
    setToken(t);
    // Keep the token out of the address bar and history once read.
    if (t) history.replaceState(null, "", "/reset");
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (password.length < 8) return setError("Use at least 8 characters.");
    if (password !== confirm) return setError("The passwords don't match.");
    setBusy(true);
    setError(null);
    try {
      const me = await api.resetPassword(token!, password);
      router.push(me.hasCharacter ? "/play" : "/create");
    } catch (err) {
      setError(err instanceof ApiError ? err.message.replace(/^[a-z]+: /, "") : "Something went wrong. Try again.");
      setBusy(false);
    }
  }

  return (
    <main className="entry">
      <section className="entry-card auth-card" aria-label="Choose a new password">
        <h1 className="auth-title">Choose a new password</h1>
        {!token ? (
          <div className="auth-form">
            <p className="notice">This page needs the link from your reset email. Ask for a new one from the sign-in screen.</p>
            <button className="btn secondary block" onClick={() => router.push("/")}>
              Back to sign in
            </button>
          </div>
        ) : (
          <form className="auth-form" onSubmit={submit} noValidate>
            <div className="field">
              <label htmlFor="np">New password</label>
              <input id="np" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} maxLength={128} />
              <span className="hint">At least 8 characters. Avoid common passwords and your username.</span>
            </div>
            <div className="field">
              <label htmlFor="np2">Confirm new password</label>
              <input id="np2" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} maxLength={128} />
            </div>
            {error && (
              <p className="error-text" role="alert">
                {error}
              </p>
            )}
            <button className="btn warm block" type="submit" disabled={busy}>
              {busy ? "Saving…" : "Save and sign in"}
            </button>
            <p className="hint">Saving signs you out everywhere else.</p>
          </form>
        )}
      </section>
    </main>
  );
}
