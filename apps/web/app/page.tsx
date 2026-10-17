"use client";

import { Briefcase, Bus, House, TreePalm, UsersRound } from "lucide-react";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, onServerWaking, type Me } from "@/lib/api";
import { CityBackdrop, dayPhase, phClock, useNow } from "@/components/CityBackdrop";
import { ForgotForm, SignInForm, SignUpForm } from "@/components/AuthForms";

// Only systems that are playable in this build are listed here.
const FEATURES = [
  { icon: House, title: "A place of your own", text: "Start in your rented room. Furnish it, then move up to a flat or an estate home." },
  { icon: Briefcase, title: "Work your way up", text: "Shifts, freelance gigs, your own stand, or paid tasks from other players." },
  { icon: UsersRound, title: "Real people", text: "Meet other players around the city, chat, and share a meeting point." },
  { icon: Bus, title: "Get around", text: "Walk, catch a keke or a bus, or fly out of the airport." },
];

type View = "signup" | "signin" | "forgot";

export default function EntryPage() {
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null);
  const [checking, setChecking] = useState(true);
  const [serverDown, setServerDown] = useState(false);
  const [view, setView] = useState<View>("signup");
  const [waking, setWaking] = useState(false);
  useEffect(() => onServerWaking(setWaking), []);
  const now = useNow();
  const phase = now === null ? null : dayPhase(now);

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

  return (
    <main className="landing">
      <CityBackdrop />
      <section className="landing-hero" aria-labelledby="hero-title">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">
            <TreePalm size={24} />
          </div>
          <span className="brand-name">
            PH<span>Life</span>
          </span>
        </div>
        <p className="hero-eyebrow">
          <span className="live-dot" aria-hidden="true" />
          {now === null ? "A multiplayer life in Port Harcourt" : `In Port Harcourt it's ${phClock(now)}${phase === "night" ? ". The city never fully sleeps" : phase === "dusk" ? ". Evening's coming in" : phase === "dawn" ? ". The city is waking up" : ". The streets are busy"}`}
        </p>
        <h1 id="hero-title">Make a life in Port Harcourt.</h1>
        <p className="lede">Explore the city, find your people, build a career and make a place of your own.</p>
        <ul className="landing-features">
          {FEATURES.map((f) => (
            <li key={f.title}>
              <span className="lf-icon" aria-hidden="true">
                <f.icon size={18} />
              </span>
              <span>
                <b>{f.title}</b>
                <small>{f.text}</small>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="entry-card auth-card" aria-label="Your account">
        {checking ? (
          <div role="status" aria-live="polite" className="auth-loading">
            <div className="spinner" />
            <span>{waking ? "Starting the game server…" : "Checking your session…"}</span>
            {waking && <small className="auth-wake">It was asleep after a quiet spell. This can take up to a minute; there&apos;s nothing you need to do.</small>}
          </div>
        ) : serverDown ? (
          <div role="alert" className="auth-form">
            <h2 className="auth-title">Can&apos;t reach PHLife</h2>
            <p className="hint">The game server isn&apos;t answering. If you&apos;re running PHLife yourself, start it with <code>npm start</code>, then try again.</p>
            <button className="btn block" onClick={() => location.reload()}>
              Try again
            </button>
          </div>
        ) : me?.user ? (
          <div className="auth-form">
            <h2 className="auth-title">Welcome back, {me.user.username}</h2>
            <button className="btn warm block" onClick={() => go(me)}>
              {me.hasCharacter ? "Continue" : "Finish setting up"}
            </button>
            <button className="btn secondary block" onClick={logout}>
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
            {view !== "forgot" && <h2 className="auth-title">{view === "signup" ? "Create your account" : "Welcome back"}</h2>}
            {view !== "forgot" && <p className="auth-sub">{view === "signup" ? "Pick a name, then choose how you look. It takes about a minute." : "Sign in to pick up where you left off."}</p>}
            {waking && (
              <p className="notice" role="status">
                The game server is starting up. This can take up to a minute; your request will go through by itself.
              </p>
            )}
            <div key={view} className="auth-view">
              {view === "signup" && <SignUpForm onDone={go} onSwitch={() => setView("signin")} />}
              {view === "signin" && <SignInForm onDone={go} onSwitch={() => setView("signup")} onForgot={() => setView("forgot")} />}
              {view === "forgot" && <ForgotForm onBack={() => setView("signin")} />}
            </div>
          </>
        )}
        <p className="entry-foot">
          Free to play. Naira in PHLife is game money: it has no cash value and can&apos;t be withdrawn. Businesses and characters are fictional; the city is inspired by Port Harcourt.
        </p>
      </section>
    </main>
  );
}
