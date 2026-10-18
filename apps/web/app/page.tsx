"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api, onServerWaking, type Me } from "@/lib/api";
import { ForgotForm, SignInForm, SignUpForm } from "@/components/AuthForms";
import { dayPhase, phClock, useNow, type DayPhase } from "@/lib/cityClock";
import { LiveCity } from "@/components/city/LiveCity";

type View = "signup" | "signin" | "forgot";

export default function EntryPage() {
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null);
  const [checking, setChecking] = useState(true);
  const [serverDown, setServerDown] = useState(false);
  const [view, setView] = useState<View>("signup");
  const [waking, setWaking] = useState(false);
  const [night, setNight] = useState<boolean | null>(null);
  const accountRef = useRef<HTMLElement>(null);
  useEffect(() => onServerWaking(setWaking), []);
  const now = useNow();
  const phase: DayPhase = now === null ? "dusk" : dayPhase(now);
  const isNight = night ?? (phase === "night" || phase === "dusk");
  // Real, aggregate presence only (the server's count of connected players); nothing shown when it's 0 or unknown.
  const [online, setOnline] = useState<number | null>(null);
  useEffect(() => {
    fetch("/api/world/online")
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { online?: number } | null) => typeof j?.online === "number" && setOnline(j.online))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    api
      .me()
      .then(setMe)
      .catch(() => setServerDown(true))
      .finally(() => setChecking(false));
  }, []);

  const go = (r: Me) => router.push(r.hasCharacter ? "/play" : "/create");

  async function logout() {
    await api.logout().catch(() => undefined);
    setMe({ user: null, hasCharacter: false });
    setView("signin");
  }

  const toAccount = (v: View) => {
    setView(v);
    accountRef.current?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" });
  };

  return (
    <div className="welcome">
      <a className="skip-link" href="#account">
        Skip to sign in
      </a>
      <header className="w-nav">
        <a className="w-mark" href="/" aria-label="PHLife home">
          PH<span>Life</span>
        </a>
        <nav aria-label="Page">
          <button type="button" onClick={() => toAccount("signin")}>
            Sign in
          </button>
        </nav>
      </header>

      <main>
        <section className="w-city" aria-labelledby="hero-title" data-night={isNight || undefined}>
          <LiveCity night={isNight} />
          <div className="w-city-copy">
            <h1 id="hero-title">Make a life in Port Harcourt.</h1>
            <p className="w-lead">A multiplayer life game in a city drawn from Port Harcourt&apos;s streets and creeks. Rent a room, find work and meet the people who live there.</p>
            <div className="w-city-meta">
              <div className="w-daynight" role="radiogroup" aria-label="Light the city by day or at night">
                <button type="button" role="radio" aria-checked={!isNight} onClick={() => setNight(false)}>
                  Day
                </button>
                <button type="button" role="radio" aria-checked={isNight} onClick={() => setNight(true)}>
                  Night
                </button>
              </div>
              <p className="w-clock">
                {now === null ? "The city keeps Port Harcourt's own clock." : `${phClock(now)} in Port Harcourt`}
                {online !== null && online > 0 && <span className="w-online"> · {online === 1 ? "1 player" : `${online} players`} in the city now</span>}
              </p>
            </div>
          </div>
          <section className="w-account" id="account" ref={accountRef} aria-label="Your account">
            {checking ? (
              <div role="status" aria-live="polite" className="w-wait">
                <span className="spinner" />
                <span>{waking ? "Starting the game server…" : "Checking your session…"}</span>
                {waking && <small>It was asleep after a quiet spell. This can take up to a minute; there&apos;s nothing you need to do.</small>}
              </div>
            ) : serverDown ? (
              <div role="alert" className="auth-form">
                <h2 className="auth-title">Can&apos;t reach PHLife</h2>
                <p className="hint">The game server isn&apos;t answering. If you&apos;re running PHLife yourself, start it with <code>npm start</code>, then try again.</p>
                <button className="w-primary" onClick={() => location.reload()}>
                  Try again
                </button>
              </div>
            ) : me?.user ? (
              <div className="auth-form">
                <h2 className="auth-title">Welcome back, {me.user.username}</h2>
                <button className="w-primary" onClick={() => go(me)}>
                  {me.hasCharacter ? "Back to the city" : "Finish your character"}
                </button>
                <button className="w-text" onClick={logout}>
                  Sign out
                </button>
              </div>
            ) : (
              <>
                {view !== "forgot" && (
                  <div className="auth-switcher" role="tablist" aria-label="New or returning player">
                    <button role="tab" aria-selected={view === "signup"} onClick={() => setView("signup")}>
                      New player
                    </button>
                    <button role="tab" aria-selected={view === "signin"} onClick={() => setView("signin")}>
                      Returning player
                    </button>
                  </div>
                )}
                {waking && (
                  <p className="notice" role="status">
                    The game server is starting up. This can take up to a minute; your request will go through by itself.
                  </p>
                )}
                <div key={view} className="auth-view">
                  {view === "signup" && <SignUpForm onDone={go} onSwitch={() => setView("signin")} />}
                  {view === "signin" && <SignInForm onDone={go} onSwitch={() => setView("signup")} onForgot={() => setView("forgot")} />}
                  {view === "forgot" && <ForgotForm onBack={() => setView("signin")} onDone={go} />}
                </div>
              </>
            )}
          </section>
        </section>

      </main>

    </div>
  );
}
