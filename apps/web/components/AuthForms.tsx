"use client";

import { Check, Circle, Eye, EyeOff } from "lucide-react";
import { useEffect, useId, useState, type FormEvent } from "react";
import { ApiError, api, type Me } from "@/lib/api";

const USERNAME_RE = /^[A-Za-z0-9_]{3,20}$/;
const EMAIL_RE = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]{2,}$/;
// Mirrors the server's short deny-list; the server always has the final say.
const COMMON = ["password", "password1", "password123", "12345678", "123456789", "1234567890", "qwertyuiop", "qwerty123", "iloveyou", "11111111", "00000000", "abcd1234", "letmein1", "welcome1", "football", "princess", "sunshine", "admin123", "passw0rd", "nigeria1", "phlife123", "portharcourt"];

function passwordChecks(pw: string, username: string) {
  const p = pw.toLowerCase();
  return [
    { ok: pw.length >= 8, label: "At least 8 characters" },
    { ok: pw.length > 0 && !COMMON.includes(p), label: "Not a common password" },
    { ok: pw.length > 0 && (!username || !p.includes(username.toLowerCase())), label: "Doesn't contain your username" },
  ];
}

function PasswordInput({ id, value, onChange, autoComplete, describedBy, invalid }: { id: string; value: string; onChange: (v: string) => void; autoComplete: string; describedBy?: string; invalid?: boolean }) {
  const [show, setShow] = useState(false);
  return (
    <div className="pw-wrap">
      <input id={id} type={show ? "text" : "password"} autoComplete={autoComplete} value={value} onChange={(e) => onChange(e.target.value)} maxLength={128} aria-describedby={describedBy} aria-invalid={invalid || undefined} />
      <button type="button" className="pw-toggle" onClick={() => setShow((s) => !s)} aria-label={show ? "Hide password" : "Show password"} aria-pressed={show}>
        {show ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
      </button>
    </div>
  );
}

const message = (err: unknown) => (err instanceof ApiError ? err.message.replace(/^[a-z]+: /, "") : "Something went wrong. Check your connection and try again.");

export function SignUpForm({ onDone, onSwitch }: { onDone: (me: Me) => void; onSwitch: () => void }) {
  const ids = { u: useId(), e: useId(), p: useId(), c: useId(), checks: useId(), age: useId() };
  const [adult, setAdult] = useState(false);
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const checks = passwordChecks(password, username);
  const userOk = USERNAME_RE.test(username.trim());
  const emailOk = EMAIL_RE.test(email.trim());
  const pwOk = checks.every((c) => c.ok);
  const matchOk = confirm.length > 0 && confirm === password;
  const valid = userOk && emailOk && pwOk && matchOk && adult;
  const touch = (k: string) => setTouched((t) => ({ ...t, [k]: true }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    setTouched({ u: true, e: true, p: true, c: true, age: true });
    if (!valid) return;
    setError(null);
    setBusy(true);
    try {
      onDone(await api.register(username.trim(), email.trim(), password, adult));
    } catch (err) {
      setError(message(err));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="auth-form" aria-label="Create an account">
      <div className="field">
        <label htmlFor={ids.u}>Username</label>
        <input id={ids.u} autoComplete="username" autoCapitalize="none" spellCheck={false} value={username} onChange={(e) => setUsername(e.target.value)} onBlur={() => touch("u")} maxLength={20} aria-describedby={`${ids.u}-h`} aria-invalid={(touched.u && !userOk) || undefined} />
        <span id={`${ids.u}-h`} className={`hint${touched.u && !userOk ? " bad" : ""}`}>
          {touched.u && !userOk ? "Use 3–20 letters, numbers or underscores." : "Your name in the city. Other players see it."}
        </span>
      </div>
      <div className="field">
        <label htmlFor={ids.e}>Email</label>
        <input id={ids.e} type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false} value={email} onChange={(e) => setEmail(e.target.value)} onBlur={() => touch("e")} maxLength={254} aria-describedby={`${ids.e}-h`} aria-invalid={(touched.e && !emailOk) || undefined} />
        <span id={`${ids.e}-h`} className={`hint${touched.e && !emailOk ? " bad" : ""}`}>
          {touched.e && !emailOk ? "That doesn't look like an email address." : "Private. Only used to recover your account."}
        </span>
      </div>
      <div className="field">
        <label htmlFor={ids.p}>Password</label>
        <PasswordInput id={ids.p} value={password} onChange={(v) => (setPassword(v), touch("p"))} autoComplete="new-password" describedBy={ids.checks} invalid={touched.p && !pwOk} />
        <ul className="pw-checks" id={ids.checks} aria-label="Password requirements">
          {checks.map((c) => (
            <li key={c.label} className={c.ok ? "ok" : ""}>
              {c.ok ? <Check size={13} aria-hidden="true" /> : <Circle size={11} aria-hidden="true" />}
              <span>{c.label}</span>
              <span className="sr-only">{c.ok ? " (met)" : " (not met yet)"}</span>
            </li>
          ))}
        </ul>
      </div>
      <div className="field">
        <label htmlFor={ids.c}>Confirm password</label>
        <PasswordInput id={ids.c} value={confirm} onChange={(v) => setConfirm(v)} autoComplete="new-password" describedBy={`${ids.c}-h`} invalid={touched.c && !matchOk} />
        {touched.c && !matchOk && (
          <span id={`${ids.c}-h`} className="hint bad">
            {confirm ? "The passwords don't match." : "Type your password again."}
          </span>
        )}
      </div>
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
      <div className="field age-field">
        <label className="check" htmlFor={ids.age}>
          <input id={ids.age} type="checkbox" checked={adult} onChange={(e) => setAdult(e.target.checked)} aria-describedby={`${ids.age}-h`} aria-invalid={(touched.age && !adult) || undefined} />
          <span>I&apos;m 18 or older</span>
        </label>
        <span id={`${ids.age}-h`} className={`hint${touched.age && !adult ? " bad" : ""}`}>
          {touched.age && !adult ? "PHLife is for adults: you must be 18 or older to create an account." : "PHLife is for players aged 18 and over."}
        </span>
      </div>
      <p className="auth-legal">
        By creating an account you agree to the{" "}
        <a href="/legal/terms" target="_blank" rel="noopener">
          Terms of service
        </a>{" "}
        and confirm you&apos;ve read the{" "}
        <a href="/legal/privacy" target="_blank" rel="noopener">
          Privacy notice
        </a>{" "}
        and the{" "}
        <a href="/legal/disclaimer" target="_blank" rel="noopener">
          Game disclaimer
        </a>
        .
      </p>
      <button className="btn warm block" type="submit" disabled={busy}>
        {busy ? "Creating your account…" : "Create account"}
      </button>
      <p className="auth-switch">
        Already playing?{" "}
        <button type="button" className="link-btn" onClick={onSwitch}>
          Sign in
        </button>
      </p>
    </form>
  );
}

export function SignInForm({ onDone, onSwitch, onForgot }: { onDone: (me: Me) => void; onSwitch: () => void; onForgot: () => void }) {
  const ids = { i: useId(), p: useId() };
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!identifier.trim() || !password) return setError("Enter your username or email, and your password.");
    setError(null);
    setBusy(true);
    try {
      onDone(await api.login(identifier.trim(), password));
    } catch (err) {
      setError(message(err));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="auth-form" aria-label="Sign in">
      <div className="field">
        <label htmlFor={ids.i}>Username or email</label>
        <input id={ids.i} autoComplete="username" autoCapitalize="none" spellCheck={false} value={identifier} onChange={(e) => setIdentifier(e.target.value)} maxLength={254} />
      </div>
      <div className="field">
        <div className="label-row">
          <label htmlFor={ids.p}>Password</label>
          <button type="button" className="link-btn small" onClick={onForgot}>
            Forgot password?
          </button>
        </div>
        <PasswordInput id={ids.p} value={password} onChange={setPassword} autoComplete="current-password" />
      </div>
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
      <button className="btn warm block" type="submit" disabled={busy}>
        {busy ? "Signing in…" : "Sign in"}
      </button>
      <p className="auth-switch">
        New to PHLife?{" "}
        <button type="button" className="link-btn" onClick={onSwitch}>
          Create an account
        </button>
      </p>
    </form>
  );
}

export function ForgotForm({ onBack, onDone }: { onBack: () => void; onDone?: (me: Me) => void }) {
  const id = useId();
  const [withCode, setWithCode] = useState(false);
  const [identifier, setIdentifier] = useState("");
  const [available, setAvailable] = useState<boolean | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api.recovery().then((r) => setAvailable(r.available)).catch(() => setAvailable(false));
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (identifier.trim().length < 3) return setError("Enter the username or email on your account.");
    setBusy(true);
    setError(null);
    try {
      const r = await api.forgot(identifier.trim());
      setDone(r.message);
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }

  if (withCode) return <RecoveryCodeForm onBack={() => setWithCode(false)} onDone={onDone} />;
  const codeLink = (
    <p className="auth-switch">
      Have a recovery code?{" "}
      <button type="button" className="link-btn" onClick={() => setWithCode(true)}>
        Use it here
      </button>
    </p>
  );

  if (available === false)
    return (
      <div className="auth-form" role="region" aria-label="Password recovery">
        <h2 className="auth-title">Reset your password</h2>
        <p className="notice">
          Email recovery isn&apos;t switched on yet. If you can&apos;t sign in, email <a href="mailto:support@phlife.app?subject=PHLife%20account%20access">support@phlife.app</a> from the email address on your account. Never send your password.
        </p>
        <button type="button" className="btn secondary block" onClick={onBack}>
          Back to sign in
        </button>
        {codeLink}
      </div>
    );

  return (
    <form onSubmit={submit} noValidate className="auth-form" aria-label="Password recovery">
      <h2 className="auth-title">Reset your password</h2>
      {done ? (
        <p className="notice ok" role="status">
          {done}
        </p>
      ) : (
        <>
          <p className="hint" style={{ marginTop: -4 }}>
            We&apos;ll email a link to the address on your account. It works once, for 30 minutes.
          </p>
          <div className="field">
            <label htmlFor={id}>Username or email</label>
            <input id={id} autoComplete="username" autoCapitalize="none" spellCheck={false} value={identifier} onChange={(e) => setIdentifier(e.target.value)} maxLength={254} disabled={available === null} />
          </div>
          {error && (
            <p className="error-text" role="alert">
              {error}
            </p>
          )}
          <button className="btn warm block" type="submit" disabled={busy || available === null}>
            {busy ? "Sending…" : "Send reset link"}
          </button>
        </>
      )}
      {codeLink}
      <p className="auth-switch">
        <button type="button" className="link-btn" onClick={onBack}>
          Back to sign in
        </button>
      </p>
    </form>
  );
}

/** Accounts without an email recover with a one-time code (given when the account was created). */
function RecoveryCodeForm({ onBack, onDone }: { onBack: () => void; onDone?: (me: Me) => void }) {
  const ids = { u: useId(), c: useId(), p: useId() };
  const [username, setUsername] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [left, setLeft] = useState<number | null>(null);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!username.trim() || code.trim().length < 16 || !password) return setError("Enter your username, the recovery code and a new password.");
    setBusy(true);
    setError(null);
    try {
      const r = await api.recoverWithCode(username.trim(), code.trim(), password);
      setLeft(r.codesLeft);
      onDone?.({ user: r.user, hasCharacter: r.hasCharacter });
    } catch (err) {
      setError(message(err));
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} noValidate className="auth-form" aria-label="Recover with a code">
      <h2 className="auth-title">Use a recovery code</h2>
      <p className="hint" style={{ marginTop: -4 }}>
        Each code works once. It sets a new password and signs you out everywhere else.
      </p>
      <div className="field">
        <label htmlFor={ids.u}>Username</label>
        <input id={ids.u} autoComplete="username" autoCapitalize="none" spellCheck={false} value={username} onChange={(e) => setUsername(e.target.value)} maxLength={20} />
      </div>
      <div className="field">
        <label htmlFor={ids.c}>Recovery code</label>
        <input id={ids.c} autoComplete="one-time-code" autoCapitalize="characters" spellCheck={false} value={code} onChange={(e) => setCode(e.target.value)} maxLength={40} placeholder="XXXX-XXXX-XXXX-XXXX" />
      </div>
      <div className="field">
        <label htmlFor={ids.p}>New password</label>
        <PasswordInput id={ids.p} value={password} onChange={setPassword} autoComplete="new-password" />
      </div>
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
      {left !== null && (
        <p className="notice ok" role="status">
          Password changed. {left} recovery code{left === 1 ? "" : "s"} left.
        </p>
      )}
      <button className="btn warm block" type="submit" disabled={busy}>
        {busy ? "Checking…" : "Set new password"}
      </button>
      <p className="auth-switch">
        <button type="button" className="link-btn" onClick={onBack}>
          Back
        </button>
      </p>
    </form>
  );
}
