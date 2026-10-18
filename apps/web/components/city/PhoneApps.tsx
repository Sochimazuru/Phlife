"use client";

import { useEffect, useRef, useState } from "react";
import { BatteryFull, Book, Music, ShoppingBasket, Signal, Wifi, X } from "lucide-react";
import { adForSlot, PHONE_APPS, SKILLS, VENUES, isShowLive, skillLevel, type VenueKind } from "@phlife/shared";
import { Panel, PhoneScreen } from "@/components/Panel";
import { AppIcon, VenueIcon } from "@/components/icons";
import { useGame, useNow } from "@/lib/store";
import { useUiPrefs } from "@/lib/settings";

/**
 * The PHLife phone: an original handset design (inspired by modern mobile OS conventions — status bar,
 * icon grid, favourites dock, home indicator), not a copy of any real device. Apps open inside the frame;
 * the back bar or the home indicator returns to the home screen.
 */
export function Phone({
  app,
  badges = {},
  renderApp,
  onOpen,
  onHome,
  onClose,
  onVenue,
}: {
  onVenue?: (v: VenueKind) => void;
  app: string | null;
  badges?: Record<string, number>;
  renderApp: (id: string) => React.ReactNode;
  onOpen: (app: string) => void;
  onHome: () => void;
  onClose: () => void;
}) {
  const { toast, character } = useGame();
  const now = useNow(20_000);
  const wat = new Date(now + 3600_000);
  const time = `${String(wat.getUTCHours()).padStart(2, "0")}:${String(wat.getUTCMinutes()).padStart(2, "0")}`;
  const live = PHONE_APPS.filter((a) => a.status === "live");
  const soon = PHONE_APPS.filter((a) => a.status === "soon");
  const dockIds = ["wallet", "map", "transport", "chat"];
  const ref = useRef<HTMLDivElement>(null);
  const ui = useUiPrefs();
  // Apps you've opened this time stay mounted (hidden) so switching back keeps their scroll position and state.
  const [visited, setVisited] = useState<string[]>([]);
  useEffect(() => {
    if (app) setVisited((v) => [app, ...v.filter((x) => x !== app)].slice(0, 4));
  }, [app]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      if (app) onHome();
      else onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [app, onHome, onClose]);
  useEffect(() => {
    // preventScroll: focusing must never scroll the page (and with it the city) on a phone browser.
    ref.current?.focus({ preventScroll: true });
  }, [app]);
  const tile = (a: (typeof PHONE_APPS)[number], dock = false) => (
    <button
      key={a.id}
      className={`app-tile${a.status === "soon" ? " soon" : ""}${dock ? " in-dock" : ""}`}
      onClick={() => (a.status === "live" ? onOpen(a.id) : toast("info", `${a.name}: ${a.note}`))}
      aria-label={a.status === "live" ? a.name : `${a.name} (coming later): ${a.note}`}
      data-app={a.id}
    >
      <span className="app-ic" style={{ background: `linear-gradient(160deg, ${a.color}, ${shade(a.color)})` }}>
        <AppIcon icon={a.icon} />
        {(badges[a.id] ?? 0) > 0 && <span className="app-badge">{badges[a.id]! > 9 ? "9+" : badges[a.id]}</span>}
      </span>
      {!dock && <span className="app-name">{a.name}</span>}
      {a.status === "soon" && <span className="soon-tag">Soon</span>}
    </button>
  );
  const hour = wat.getUTCHours();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const date = wat.toLocaleDateString("en-NG", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  return (
    <div
      className="phone-overlay"
      onClick={(e) => e.target === e.currentTarget && onClose()}
      // The phone owns its pointer and wheel input: nothing reaches the city underneath.
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
    >
      <div className={`phone${app ? " phone-on-light" : ""}`} role="dialog" aria-label="Phone" ref={ref} tabIndex={-1}>
        <div className="phone-screen">
          <div className="phone-status" aria-hidden="true">
            <span className="num">{time}</span>
            <span className="phone-sys">
              <Signal size={14} /> <Wifi size={14} /> <BatteryFull size={17} />
            </span>
          </div>
          <div className="phone-wall" data-wall={ui.wallpaper} aria-hidden="true" />
          <span className="phone-island" aria-hidden="true" />
          <PhoneScreen.Provider value={{ onHome }}>
            {visited.map((id) => (
              <div className="phone-app-wrap" key={id} hidden={id !== app} data-app-screen={id}>
                {renderApp(id)}
              </div>
            ))}
          </PhoneScreen.Provider>
          {!app && (
            <>
              <div className="phone-home">
                {/* No money here: the HUD shows your balance; the Bank and Wallet apps hold the details. */}
                <div className="phone-greeting">
                  <small>{date}</small>
                  <b>
                    {greeting}, {character.name.split(" ")[0]}
                  </b>
                </div>
                <AdBanner onOpen={onOpen} onVenue={onVenue} />
                <div className="phone-grid">{live.filter((a) => !dockIds.includes(a.id)).map((a) => tile(a))}</div>
                {soon.length > 0 && (
                  <>
                    <p className="phone-section">Coming later</p>
                    <div className="phone-grid">{soon.map((a) => tile(a))}</div>
                  </>
                )}
              </div>
              <div className="phone-dock-fade" aria-hidden="true" />
              <div className="phone-dock">{dockIds.map((id) => PHONE_APPS.find((a) => a.id === id)).filter((a): a is (typeof PHONE_APPS)[number] => !!a).map((a) => tile(a, true))}</div>
            </>
          )}
          <button className="phone-home-bar" onClick={app ? onHome : onClose} aria-label={app ? "Back to home screen" : "Put the phone away"} />
        </div>
        {/* Outside the screen, so it's always in the same place whatever app is open. */}
        <button type="button" className="phone-close" onClick={onClose} aria-label="Put the phone away">
          <X size={20} aria-hidden="true" />
          <span>Close</span>
        </button>
      </div>
    </div>
  );
}

/** A small rotating sponsor strip on the home screen: local creatives from the shared registry only. */
function AdBanner({ onOpen, onVenue }: { onOpen: (app: string) => void; onVenue?: (v: VenueKind) => void }) {
  const [now, setNow] = useState(() => Date.now());
  const { ad, nextChangeMs } = adForSlot(1000, "phone", now);
  useEffect(() => {
    const t = setTimeout(() => setNow(Date.now()), nextChangeMs + 50);
    return () => clearTimeout(t);
  }, [now, nextChangeMs]);
  const c = ad.creative;
  const click = ad.click;
  const go = click ? () => (click.kind === "app" ? onOpen(click.id) : onVenue?.(click.id as VenueKind)) : undefined;
  return (
    <button key={ad.id} className="phone-ad" style={{ background: `linear-gradient(120deg, ${c.bg[0]}, ${c.bg[1]})` }} onClick={go} disabled={!go} aria-label={`Sponsored: ${c.title}. ${c.line}`} data-ad={ad.id}>
      <span className="phone-ad-tag" style={{ color: c.accent }}>
        Sponsored · {c.tag}
      </span>
      <b>{c.title}</b>
      <small>{c.line}</small>
    </button>
  );
}

/** A slightly darker shade for icon gradients. */
function shade(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.max(0, Math.round(v * 0.72));
  return `rgb(${f(n >> 16)}, ${f((n >> 8) & 255)}, ${f(n & 255)})`;
}

interface Entry {
  venue: VenueKind;
  title: string;
  detail: string;
}

/** A directory of places for an app (jobs, events, education, market) with walk/ride shortcuts. */
function Directory({ title, subtitle, icon, tone, entries, onWalk, onRide, onClose, children }: { title: string; subtitle: string; icon: React.ReactNode; tone: string; entries: Entry[]; onWalk: (v: VenueKind) => void; onRide: (v: VenueKind) => void; onClose: () => void; children?: React.ReactNode }) {
  return (
    <Panel title={title} subtitle={subtitle} icon={icon} tone={tone} onClose={onClose}>
      {children}
      <ul className="list">
        {entries.map((e) => {
          const v = VENUES.find((x) => x.id === e.venue)!;
          return (
            <li key={`${e.venue}:${e.title}`} className="row">
              <div className="row-lead">
                <span className="row-ic" style={{ background: v.color }} aria-hidden="true">
                  <VenueIcon id={v.id} size={18} />
                </span>
                <div className="row-main">
                  <b>{e.title}</b>
                  <small>
                    {v.short} · {e.detail}
                  </small>
                </div>
              </div>
              <span style={{ display: "flex", gap: 6 }}>
                <button className="btn small secondary" onClick={() => onWalk(e.venue)}>
                  Walk
                </button>
                <button className="btn small" onClick={() => onRide(e.venue)}>
                  Ride
                </button>
              </span>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

type Nav = { onWalk: (v: VenueKind) => void; onRide: (v: VenueKind) => void; onClose: () => void };

export function EventsApp(p: Nav) {
  const now = useNow(30_000);
  const live = isShowLive(now);
  const next = 60 - (Math.floor(now / 60_000) % 60);
  return (
    <Directory
      {...p}
      title="Events"
      subtitle="Shows, nightlife and things to do"
      icon={<Music size={20} />}
      tone="#9333ea"
      entries={[
        { venue: "arena", title: live ? "Live show — on now!" : `Next show in ${next} min`, detail: "tickets at the door" },
        { venue: "club", title: "Pulse Lounge", detail: "dance, drinks, dance-offs" },
        { venue: "viewing", title: "Big match on screen", detail: "₦500 ticket" },
        { venue: "park", title: "Freedom Park (fictional)", detail: "relax or jog the loop" },
        { venue: "church", title: "Church service", detail: "optional · free" },
        { venue: "mosque", title: "Community lunch", detail: "optional · free" },
      ]}
    />
  );
}

export function EducationApp(p: Nav) {
  const { character: c } = useGame();
  return (
    <Directory
      {...p}
      title="Campus"
      subtitle="Study, skills and qualifications"
      icon={<Book size={20} />}
      tone="#4f46e5"
      entries={[
        { venue: "university", title: "Lecture, library or tutoring", detail: "Study skill" },
        { venue: "fic", title: "Financial literacy session", detail: "Civic skill" },
        { venue: "police", title: "Community safety talk", detail: "Civic skill" },
        { venue: "gym", title: "Training", detail: "Fitness skill" },
        { venue: "salon", title: "Style", detail: "Style skill" },
      ]}
    >
      <dl className="kv" style={{ marginBottom: 12 }}>
        {SKILLS.map((s) => (
          <span key={s.id} style={{ display: "contents" }}>
            <dt>{s.name}</dt>
            <dd>
              Lv {skillLevel(c.skills[s.id] ?? 0)} <small className="hint">({c.skills[s.id] ?? 0} pts)</small>
            </dd>
          </span>
        ))}
      </dl>
    </Directory>
  );
}

export function MarketApp(p: Nav) {
  return (
    <Directory
      {...p}
      title="Market & food"
      subtitle="Eat, shop and stock up"
      icon={<ShoppingBasket size={20} />}
      tone="#16a34a"
      entries={[
        { venue: "buka", title: "Mama Ibiere's Bole Spot", detail: "bole, fish, pepper soup" },
        { venue: "market", title: "Creek Market", detail: "stock for your stand" },
        { venue: "mall", title: "Garden City Mall", detail: "furniture, creator gear, clothes" },
        { venue: "hotel", title: "Hotel lobby", detail: "chapman by the window" },
        { venue: "club", title: "Pulse Lounge bar", detail: "zobo and chapman" },
      ]}
    />
  );
}
