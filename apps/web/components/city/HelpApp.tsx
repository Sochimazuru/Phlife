"use client";

// Help & Guide ("Ask PH Life"): a searchable, curated FAQ (no AI, no live agent) that points to the exact
// part of the game, plus the guided tour and support/report links.
import { ChevronDown, ExternalLink, LifeBuoy, Mail, Search, Sparkles } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import { HELP_GROUPS, PH_DIALOGUE, PH_SLANG, SUPPORT_EMAIL, TOUR_STEPS, searchHelp, type HelpAction, type HelpTopic } from "@phlife/shared";
import { Panel } from "@/components/Panel";

export function HelpApp({ onClose, onAction }: { onClose: () => void; onAction: (a: HelpAction) => void }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const results = useMemo(() => searchHelp(q), [q]);
  const groups = useMemo(() => {
    const m = new Map<HelpTopic["group"], HelpTopic[]>();
    for (const t of results) m.set(t.group, [...(m.get(t.group) ?? []), t]);
    return [...m.entries()];
  }, [results]);
  return (
    <Panel title="Help & Guide" subtitle="Ask PH Life: answers from the PHLife team" icon={<LifeBuoy size={20} />} tone="#0284c7" onClose={onClose}>
      <div className="help-hero">
        <b>How far? What do you need help with?</b>
        <small>Search the guide or pick a topic. These answers are written by the PHLife team, not generated.</small>
      </div>
      <label className="search" style={{ marginBottom: 10 }}>
        <Search size={16} aria-hidden="true" />
        <span className="sr-only">Search help</span>
        <input type="search" placeholder="e.g. rent a house, send money, fly to Abuja" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" />
      </label>
      {!q && (
        <button className="help-tour-card" onClick={() => onAction({ kind: "tour", label: "Tour" })}>
          <Sparkles size={18} aria-hidden="true" />
          <span>
            <b>Take the 1-minute tour</b>
            <small>Moving, the camera, the map and your phone.</small>
          </span>
        </button>
      )}
      {results.length === 0 ? (
        <div className="soon-card">
          <LifeBuoy size={20} aria-hidden="true" />
          <div>
            <b>No answer for “{q}” yet</b>
            <p className="hint" style={{ margin: "2px 0 0" }}>
              Try other words, or email <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.
            </p>
          </div>
        </div>
      ) : (
        groups.map(([g, topics]) => (
          <section key={g} aria-label={HELP_GROUPS[g]}>
            <h3 className="section-title">{HELP_GROUPS[g]}</h3>
            <ul className="help-list">
              {topics.map((t) => {
                const isOpen = open === t.id || (q.length > 2 && results[0]?.id === t.id && open === null);
                return (
                  <li key={t.id} className={`help-item${isOpen ? " open" : ""}`}>
                    <button className="help-q" aria-expanded={isOpen} aria-controls={`help-a-${t.id}`} onClick={() => setOpen(isOpen ? "" : t.id)}>
                      <span>{t.q}</span>
                      {t.status === "soon" && <span className="pill">Coming soon</span>}
                      {t.status === "partial" && <span className="pill">Partly built</span>}
                      <ChevronDown size={16} aria-hidden="true" />
                    </button>
                    <div id={`help-a-${t.id}`} className="help-a" hidden={!isOpen}>
                      {t.id === "ph-talk" ? <PhTalk /> : <p>{t.a}</p>}
                      {t.actions && (
                        <div className="help-actions">
                          {t.actions.map((a) =>
                            a.kind === "link" ? (
                              <a key={a.label} className="btn small secondary" href={a.href} target="_blank" rel="noopener">
                                {a.label} <ExternalLink size={13} aria-hidden="true" />
                              </a>
                            ) : (
                              <button key={a.label} className="btn small secondary" onClick={() => onAction(a)}>
                                {a.label}
                              </button>
                            ),
                          )}
                        </div>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ))
      )}
      <h3 className="section-title">Still stuck?</h3>
      <div className="help-support">
        <a className="btn small secondary" href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent("PHLife help")}`}>
          <Mail size={15} aria-hidden="true" /> {SUPPORT_EMAIL}
        </a>
        <a className="btn small secondary" href="/report" target="_blank" rel="noopener">
          Report a problem <ExternalLink size={13} aria-hidden="true" />
        </a>
      </div>
      <p className="hint">We read every message but can&apos;t promise a reply time. Never send your password or PIN.</p>
    </Panel>
  );
}

/**
 * Guided tour: highlights real HUD elements (data-tour attributes) one step at a time. Skippable at any step,
 * repeatable from Help, never blocks the game for longer than you want (Esc or Skip ends it).
 */
export function Tour({ onDone }: { onDone: (completed: boolean) => void }) {
  const [i, setI] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const step = TOUR_STEPS[i]!;
  useLayoutEffect(() => {
    const measure = () => {
      const el = step.target === "world" ? null : document.querySelector<HTMLElement>(`[data-tour="${step.target}"]`);
      setRect(el ? el.getBoundingClientRect() : null);
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [step.target]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onDone(false);
      if (e.key === "ArrowRight" || e.key === "Enter") next();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  const last = i === TOUR_STEPS.length - 1;
  const next = () => (last ? onDone(true) : setI(i + 1));
  const pad = 8;
  // Place the card away from the highlighted control.
  const cardStyle: React.CSSProperties = rect
    ? rect.top > window.innerHeight / 2
      ? { bottom: Math.min(window.innerHeight - rect.top + 14, window.innerHeight - 180) }
      : { top: Math.min(rect.bottom + 14, window.innerHeight - 200) }
    : { top: "38%" };
  return (
    <div className="tour" role="dialog" aria-modal="true" aria-labelledby="tour-title">
      {rect ? (
        <div className="tour-hole" style={{ left: rect.left - pad, top: rect.top - pad, width: rect.width + pad * 2, height: rect.height + pad * 2 }} />
      ) : (
        <div className="tour-dim" />
      )}
      <div className="tour-card" style={cardStyle}>
        <small className="tour-count">
          {i + 1} of {TOUR_STEPS.length}
        </small>
        <b id="tour-title">{step.title}</b>
        <p>{step.body}</p>
        <div className="tour-nav">
          <button className="btn small secondary" onClick={() => onDone(false)}>
            Skip tour
          </button>
          <span style={{ display: "flex", gap: 6 }}>
            {i > 0 && (
              <button className="btn small secondary" onClick={() => setI(i - 1)}>
                Back
              </button>
            )}
            <button className="btn small" onClick={next} autoFocus>
              {last ? "Done" : "Next"}
            </button>
          </span>
        </div>
      </div>
    </div>
  );
}

/** The PH talk glossary (from the shared dictionary): each term, what it means, and a line using it. */
function PhTalk() {
  return (
    <>
      <p>People around the city talk like Port Harcourt does. Here&apos;s what you&apos;ll hear:</p>
      <dl className="ph-talk">
        {PH_SLANG.map((t) => (
          <div key={t.term}>
            <dt>{t.term}</dt>
            <dd>
              {t.meaning}. <i>&ldquo;{t.example}&rdquo;</i>
            </dd>
          </div>
        ))}
      </dl>
      <p className="hint">In conversation: &ldquo;{PH_DIALOGUE.meeting[0]}&rdquo; &ldquo;{PH_DIALOGUE.plan[0]}&rdquo; &ldquo;{PH_DIALOGUE.leave[0]}&rdquo;</p>
    </>
  );
}
