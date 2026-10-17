"use client";
// Short, accessible mini-games. Scores are self-reported to the server, which clamps them and weighs them
// lightly (see activities.ts), so these are for fun and feel, not for minting money.
import { useEffect, useRef, useState } from "react";

/** Rhythm: tap (or press Space) when the moving marker is inside the zone. 8 beats → score 0–100. */
export function RhythmGame({ onDone, label = "Dance" }: { onDone: (score: number) => void; label?: string }) {
  const BEATS = 8;
  const [beat, setBeat] = useState(0);
  const [hits, setHits] = useState(0);
  const [t, setT] = useState(0);
  const [flash, setFlash] = useState<"hit" | "miss" | null>(null);
  const start = useRef(performance.now());
  const done = useRef(false);
  const tapped = useRef(-1);
  useEffect(() => {
    let raf = 0;
    const loop = () => {
      const el = (performance.now() - start.current) / 1000;
      const b = Math.floor(el / 1.1);
      setT((el % 1.1) / 1.1);
      setBeat(b);
      if (b >= BEATS && !done.current) {
        done.current = true;
        return;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);
  useEffect(() => {
    if (beat >= BEATS) onDone(Math.round((hits / BEATS) * 100));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fire once at the end
  }, [beat >= BEATS]);
  const tap = () => {
    if (beat >= BEATS || tapped.current === beat) return;
    tapped.current = beat;
    const ok = t > 0.42 && t < 0.68;
    if (ok) setHits((h) => h + 1);
    setFlash(ok ? "hit" : "miss");
    setTimeout(() => setFlash(null), 220);
  };
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.code === "Space" || e.key === "Enter") {
        e.preventDefault();
        tap();
      }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  });
  return (
    <div className="minigame" role="group" aria-label={`${label} mini-game`}>
      <p className="hint">Tap when the dot is in the glowing zone. Beat {Math.min(beat + 1, BEATS)} of {BEATS} · {hits} on the beat</p>
      <div className={`rhythm-track${flash ? ` ${flash}` : ""}`} aria-hidden="true">
        <div className="zone" />
        <div className="dot" style={{ left: `${t * 100}%` }} />
      </div>
      <button className="btn block" onClick={tap} disabled={beat >= BEATS}>
        {label}! <kbd>Space</kbd>
      </button>
    </div>
  );
}

/** Taps: hit the pads as they light up (8 seconds). Score = share of lit pads hit. */
export function TapsGame({ onDone, label = "Go" }: { onDone: (score: number) => void; label?: string }) {
  const [lit, setLit] = useState<number | null>(null);
  const [shown, setShown] = useState(0);
  const [hits, setHits] = useState(0);
  const [left, setLeft] = useState(8);
  const finished = useRef(false);
  useEffect(() => {
    const id = setInterval(() => {
      setLit(Math.floor(Math.random() * 6));
      setShown((s) => s + 1);
    }, 900);
    const clock = setInterval(() => setLeft((l) => l - 1), 1000);
    return () => {
      clearInterval(id);
      clearInterval(clock);
    };
  }, []);
  useEffect(() => {
    if (left <= 0 && !finished.current) {
      finished.current = true;
      onDone(Math.round((hits / Math.max(1, shown)) * 100));
    }
  }, [left, hits, shown, onDone]);
  return (
    <div className="minigame" role="group" aria-label={`${label} mini-game`}>
      <p className="hint">
        Tap the glowing pad. {left > 0 ? `${left}s left` : "Time!"} · {hits} hit
      </p>
      <div className="pads">
        {Array.from({ length: 6 }, (_, i) => (
          <button
            key={i}
            className={`pad${lit === i ? " lit" : ""}`}
            aria-label={lit === i ? "Lit pad: tap now" : "Pad"}
            disabled={left <= 0}
            onClick={() => {
              if (lit === i) {
                setHits((h) => h + 1);
                setLit(null);
              }
            }}
          />
        ))}
      </div>
    </div>
  );
}

const QUIZ = [
  { q: "A stranger DMs: 'Send ₦5,000 and I'll double it in an hour.' What is it?", a: ["A scam", "A good deal", "A bank promo"], ok: 0 },
  { q: "Someone asks for your OTP to 'verify your account'. You…", a: ["Share it quickly", "Never share it", "Share half of it"], ok: 1 },
  { q: "A sensible first step with this week's pay?", a: ["Spend it all today", "Set aside savings first", "Lend it to anyone who asks"], ok: 1 },
  { q: "An 'investment' guarantees 40% a month. That's…", a: ["Normal", "A red flag", "Government-backed"], ok: 1 },
];

/** Quiz: three quick money-safety questions. */
export function QuizGame({ onDone }: { onDone: (score: number) => void }) {
  const [qs] = useState(() => [...QUIZ].sort(() => Math.random() - 0.5).slice(0, 3));
  const [i, setI] = useState(0);
  const [right, setRight] = useState(0);
  const q = qs[i];
  if (!q) return null;
  return (
    <div className="minigame" role="group" aria-label="Quiz">
      <p className="hint">
        Question {i + 1} of {qs.length}
      </p>
      <p style={{ fontWeight: 700, margin: "6px 0 10px" }}>{q.q}</p>
      <div style={{ display: "grid", gap: 8 }}>
        {q.a.map((a, k) => (
          <button
            key={a}
            className="btn secondary block"
            onClick={() => {
              const r = right + (k === q.ok ? 1 : 0);
              setRight(r);
              if (i + 1 >= qs.length) onDone(Math.round((r / qs.length) * 100));
              else setI(i + 1);
            }}
          >
            {a}
          </button>
        ))}
      </div>
    </div>
  );
}
