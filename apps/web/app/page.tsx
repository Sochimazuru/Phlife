"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { HOMES, KEKE_HOME_TO_GYM, STARTING_CASH, employeeRank, formatNaira } from "@phlife/shared";
import { api, onServerWaking, type Me } from "@/lib/api";
import { ForgotForm, SignInForm, SignUpForm } from "@/components/AuthForms";
import { dayPhase, phClock, useNow, type DayPhase } from "@/lib/cityClock";

type View = "signup" | "signin" | "forgot";

// Real numbers from the game's rules (shared package), not marketing figures.
const ROOM = HOMES.find((h) => h.id === "selfcon")!;
const SHIFT = employeeRank(0); // a first shift at the logistics yard
const KEKE_TO_GYM = KEKE_HOME_TO_GYM; // the game's fare, door to door (checked by facts.test.ts)
const WEEK_END = STARTING_CASH + SHIFT.pay - KEKE_TO_GYM;

/** Real renders from the game at each time of day (captured from the renderer itself). */
const HERO: Record<DayPhase, { src: string; alt: string }> = {
  dawn: { src: "street-day", alt: "In-game render: players walking along the New Creek boardwalk in the morning" },
  day: { src: "street-day", alt: "In-game render: players walking along the New Creek boardwalk by day" },
  dusk: { src: "street-dusk", alt: "In-game render: players on the New Creek boardwalk road at dusk" },
  night: { src: "street-night", alt: "In-game render: players crossing the road by the creek at night" },
};

const PLACES: { name: string; line: string; img: string; alt: string; clip?: string }[] = [
  { name: "Mama Ibiere's Bole Spot", line: "Roasted plantain and fish by the keke park, the first errand of your first day.", img: "street-dusk-poster", clip: "street-dusk", alt: "In-game footage: the bole spot beside New Creek Keke Park, with a car passing" },
  { name: "Creek Market", line: "Buy stock for your stand, or just something to eat.", img: "market-day", alt: "In-game render: Creek Market's rust, green and blue roofs by the creek" },
  { name: "New Creek Keke Park", line: "Cheap rides across the city. The fare is quoted before you get in.", img: "keke-park", alt: "In-game render: the keke park in New Creek Layout" },
  { name: "Port Harcourt International Airport", line: "PH Live Air flies to Lagos and Abuja.", img: "airport", alt: "In-game render: the airport terminal and apron from above" },
  { name: "Okrika Jetty", line: "Boats tied up at the end of the waterfront, the creek wide open beyond.", img: "okrika-jetty", alt: "In-game render: Okrika Jetty at dusk, two boats beside the timber jetty" },
];
const MORE_PLACES = ["Riverline Logistics Yard", "Uniport, Choba", "Rivers State University", "Mile One Market", "Isaac Boro Park", "Garden City Mall", "Iron Rivers Gym", "Pulse Lounge", "Garden Crest Estate"];

/** Section parts rise into place once, as the section enters (content is visible without script). */
function useReveal() {
  useEffect(() => {
    const els = [...document.querySelectorAll<HTMLElement>("[data-reveal]")];
    if (!("IntersectionObserver" in window) || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    document.documentElement.classList.add("reveal-on");
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries)
          if (e.isIntersecting) {
            e.target.classList.add("in");
            io.unobserve(e.target);
          }
      },
      { rootMargin: "0px 0px -10% 0px" },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);
}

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
  const [reduced, setReduced] = useState(true);
  useEffect(() => setReduced(matchMedia("(prefers-reduced-motion: reduce)").matches), []);
  useReveal();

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

  const hero = HERO[phase];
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
          <a href="#first-week">Your first week</a>
          <a href="#places">Places</a>
          <button type="button" onClick={() => toAccount("signin")}>
            Sign in
          </button>
        </nav>
      </header>

      <main>
        <section className="w-hero" aria-labelledby="hero-title">
          <div className="w-hero-copy">
            <h1 id="hero-title" data-reveal>
              Make a life in Port Harcourt.
            </h1>
            <p className="w-lead" data-reveal>
              A multiplayer life game in a city drawn from Port Harcourt&apos;s streets and creeks. Rent a room, find work and meet the people who live there.
            </p>
            <p className="w-clock" data-reveal>
              {now === null ? "The city keeps Port Harcourt's own clock." : `In Port Harcourt it's ${phClock(now)}. The street in the picture is lit for this hour.`}
            </p>

            <section className="w-account" id="account" ref={accountRef} aria-label="Your account" data-reveal>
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
                    {view === "forgot" && <ForgotForm onBack={() => setView("signin")} />}
                  </div>
                </>
              )}
            </section>
          </div>
          <figure className="w-hero-shape">
            <div className="w-gable">
              <img src={`/assets/welcome/${hero.src}-1600.webp`} srcSet={`/assets/welcome/${hero.src}-800.webp 800w, /assets/welcome/${hero.src}-1600.webp 1600w`} sizes="(max-width: 899px) 130vw, 70vw" alt={hero.alt} width={1600} height={1000} />
            </div>
            <figcaption>In-game render, {phase === "day" || phase === "dawn" ? "by day" : phase === "dusk" ? "at dusk" : "at night"}</figcaption>
          </figure>
        </section>

        <section className={`w-show ${isNight ? "night" : "day"}`} aria-labelledby="show-title">
          <div className="w-show-copy">
            <h2 id="show-title" data-reveal>
              The city {isNight ? "at night" : "by day"}
            </h2>
            <p data-reveal>PHLife keeps Port Harcourt&apos;s own clock. When the sun goes down over the creek, it goes down in the game, and the market lights come on.</p>
          </div>
          <div className="w-switch" data-ui role="radiogroup" aria-label="Show the city by day or at night">
            <button role="radio" aria-checked={!isNight} onClick={() => setNight(false)}>
              Day
            </button>
            <button role="radio" aria-checked={isNight} onClick={() => setNight(true)}>
              Night
            </button>
          </div>
          <figure className="w-show-picture" data-reveal>
            <img src={`/assets/welcome/market-${isNight ? "night" : "day"}-1600.webp`} alt={`In-game render: Creek Market ${isNight ? "at night" : "by day"}`} width={1600} height={1000} loading="lazy" />
            <figcaption>Creek Market, in-game render</figcaption>
          </figure>
        </section>

        <section className="w-week" id="first-week" aria-labelledby="week-title">
          {[
            { clause: "First you get a room.", rows: [[`${ROOM.name}, New Creek Layout`, `${formatNaira(ROOM.weeklyRent)} a week, paid`]], total: STARTING_CASH, state: "Your week starts" },
            { clause: "Then you take a shift.", rows: [[`${ROOM.name}`, "rent paid"], [`${SHIFT.title} shift, Logistics Yard`, `+${formatNaira(SHIFT.pay)}`]], total: STARTING_CASH + SHIFT.pay, state: "Working" },
            { clause: "Then you get around.", rows: [[`${SHIFT.title} shift`, `+${formatNaira(SHIFT.pay)}`], ["Keke to Iron Rivers Gym", `−${formatNaira(KEKE_TO_GYM)}`]], total: WEEK_END, state: "Out in the city" },
            { clause: "Then the week is yours.", rows: [["One shift, one ride, rent paid", ""]], total: WEEK_END, state: "Balance" },
          ].map((f, i) => (
            <div key={f.clause} className={`w-field f${i + 1}`} data-reveal>
              {i === 0 && <h2 id="week-title">Your first week</h2>}
              <article className="w-card" data-ui aria-label={`${f.state}: ${formatNaira(f.total)}`}>
                <header>
                  <span>PHLife Bank</span>
                  <span>{f.state}</span>
                </header>
                <ul>
                  {f.rows.map(([a, b]) => (
                    <li key={a}>
                      <span>{a}</span>
                      <span className="num">{b}</span>
                    </li>
                  ))}
                </ul>
                <footer>
                  <span>Cash</span>
                  <b className="num">{formatNaira(f.total)}</b>
                </footer>
              </article>
              <p className="w-clause">{f.clause}</p>
            </div>
          ))}
        </section>

        <section className="w-places" id="places" aria-labelledby="places-title">
          <h2 id="places-title" data-reveal>
            Places to go
          </h2>
          <ul className="w-place-list">
            {PLACES.map((p) => (
              <li key={p.name} data-reveal>
                {p.clip ? (
                  <video src={`/assets/welcome/${p.clip}.webm`} poster={`/assets/welcome/${p.img}.webp`} aria-label={p.alt} width={960} height={540} muted loop playsInline autoPlay={!reduced} preload="metadata" />
                ) : (
                  <img src={`/assets/welcome/${p.img}-800.webp`} alt={p.alt} width={800} height={500} loading="lazy" />
                )}
                <h3>{p.name}</h3>
                <p>{p.line}</p>
              </li>
            ))}
          </ul>
          <p className="w-more" data-reveal>
            And {MORE_PLACES.slice(0, -1).join(", ")} and {MORE_PLACES.at(-1)}, across 28 districts. Places marked &ldquo;in-game&rdquo; are the game&apos;s own versions; businesses and characters are fictional.
          </p>
        </section>
      </main>

      <footer className="w-foot">
        <p className="w-foot-name" aria-hidden="true">
          PHLife
        </p>
        <div className="w-foot-row">
          <ul className="w-foot-reach">
            <li>
              <a href="mailto:support@phlife.app">support@phlife.app</a>
            </li>
            <li>
              <a href="/report">Report a problem</a>
            </li>
          </ul>
          <div className="w-foot-links">
            <div>
              <b>Play</b>
              <button type="button" onClick={() => toAccount("signup")}>
                Create a character
              </button>
              <button type="button" onClick={() => toAccount("signin")}>
                Sign in
              </button>
            </div>
            <div>
              <b>Legal</b>
              <a href="/legal/terms">Terms of use</a>
              <a href="/legal/privacy">Privacy notice</a>
              <a href="/legal/disclaimer">Game disclaimer</a>
            </div>
          </div>
        </div>
        <div className="w-foot-legal">
          <p>Free to play. Naira in PHLife is game money: it has no cash value and can&apos;t be withdrawn. The city is inspired by Port Harcourt; its businesses and characters are fictional.</p>
          <a href="#hero-title">Back to top</a>
        </div>
      </footer>
    </div>
  );
}
