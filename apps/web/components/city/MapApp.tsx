"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Car, ChevronRight, Clock, ExternalLink, Footprints, House, Map as MapIcon, Maximize2, Megaphone, Minus, PanelRightClose, Plane, Plus, Search, Tags, UsersRound, X } from "lucide-react";
import { MAP_H, MAP_W, S, SURFACE, WORLD, billboardName, hoursFor, openState, venueAccess } from "@phlife/shared";
import { api, type LiveAd, type Neighbour } from "@/lib/api";
import { Panel } from "@/components/Panel";
import { VenueIcon } from "@/components/icons";
import { useGame } from "@/lib/store";
import { CATEGORY_LABEL, allPlaces, type Place } from "./places";
import { ShareBox } from "./Share";
import { trackUi } from "@/lib/analytics";
import { audio } from "@/lib/audio";

const COLORS: Record<number, string> = {
  [S.Grass]: "#7fb35a",
  [S.Soil]: "#b9875b",
  [S.Sand]: "#e3cf9c",
  [S.Paved]: "#c9c3b7",
  [S.Compound]: "#d6cdbd",
  [S.Plank]: "#8b6a46",
  [S.Water]: "#3f8db3",
  [S.Promenade]: "#d8d0c2",
  [S.Asphalt]: "#4b4b50",
  [S.Sidewalk]: "#a9a398",
};

let baseMap: HTMLCanvasElement | null = null;
function base(): HTMLCanvasElement {
  if (baseMap) return baseMap;
  const c = document.createElement("canvas");
  c.width = MAP_W;
  c.height = MAP_H;
  const g = c.getContext("2d")!;
  const img = g.createImageData(MAP_W, MAP_H);
  for (let i = 0; i < MAP_W * MAP_H; i++) {
    const hex = COLORS[SURFACE[i]!] ?? "#7fb35a";
    img.data[i * 4] = parseInt(hex.slice(1, 3), 16);
    img.data[i * 4 + 1] = parseInt(hex.slice(3, 5), 16);
    img.data[i * 4 + 2] = parseInt(hex.slice(5, 7), 16);
    img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  g.fillStyle = "rgba(120, 60, 40, 0.55)";
  for (const v of WORLD.venues) g.fillRect(v.rect.x, v.rect.z, v.rect.w, v.rect.d);
  baseMap = c;
  return c;
}

export interface MapControls {
  enterMapMode?(insets?: { right?: number; bottom?: number }): void;
  setMapInsets?(insets?: { right?: number; bottom?: number }): void;
  exitMapMode?(): void;
  fitCity?(): void;
  zoomBy?(f: number): void;
  previewDestination?(x: number, z: number): void;
  boardNow?(slot: number): { player: LiveAd | null; title: string; line: string; advertiser: string } | null;
}

const WALK_MPS = 4.6; // a player's walking pace
const distLabel = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${m} m`);
const walkLabel = (m: number) => {
  const min = Math.max(1, Math.round(m / WALK_MPS / 60));
  return `about ${min} min on foot`;
};

/** How much of the screen the drawer covers, so the camera frames the city in what's left. */
function drawerInsets(open: boolean) {
  if (!open) return {};
  return window.innerWidth >= 900 ? { right: 384 } : { bottom: Math.round(window.innerHeight * 0.48) };
}

type Props = {
  position: { x: number; z: number } | null;
  outside?: boolean;
  world?: MapControls | null;
  /** A marker tapped on the 3D map: select that place. */
  focusId?: string | null;
  onWalk: (p: Place) => void;
  onRide: (p: Place) => void;
  onClose: () => void;
  /** Place names on the 3D map (hidden without closing the map). */
  labels?: boolean;
  onLabels?: (on: boolean) => void;
  /** The category filter, so the 3D markers can follow it. */
  onFilter?: (cat: string) => void;
  onFly?: () => void;
  onVisit?: (n: Neighbour) => void;
  onAdvertise?: (board: number) => void;
};

type Board = { slot: number; name: string; x: number; z: number };
const BOARDS: Board[] = WORLD.billboards.map((b, slot) => ({ slot, name: billboardName(slot), x: b.x, z: b.z }));

/** The Map: the live 3D city as a whole-city map, with a Places drawer you can hide without leaving it. */
export function MapApp({ position, outside = true, world, focusId, onWalk, onRide, onClose, labels = true, onLabels, onFilter, onFly, onVisit, onAdvertise }: Props) {
  const in3d = !!world?.enterMapMode;
  useEffect(() => {
    trackUi("map.open");
  }, []);
  const { character: c } = useGame();
  const places = useMemo(() => allPlaces(c.residence), [c.residence]);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<string>("all");
  const [sel, setSel] = useState<Place | null>(null);
  const [drawer, setDrawer] = useState(true);
  const closeRef = useRef<HTMLButtonElement>(null);
  const first = useRef(true);
  const cats = useMemo(() => ["all", ...new Set(places.map((p) => p.category)), "billboards", "neighbours"], [places]);
  const [board, setBoard] = useState<Board | null>(null);
  const [neighbours, setNeighbours] = useState<Neighbour[] | null>(null);
  const [nb, setNb] = useState<Neighbour | null>(null);
  useEffect(() => onFilter?.(cat), [cat, onFilter]);
  useEffect(() => {
    if (cat !== "neighbours" || neighbours) return;
    api
      .neighbours()
      .then((r) => setNeighbours(r.neighbours))
      .catch(() => setNeighbours([]));
  }, [cat, neighbours]);
  const ql = q.toLowerCase();
  const boardsShown = BOARDS.filter((b) => !q || b.name.toLowerCase().includes(ql));
  const neighboursShown = (neighbours ?? []).filter((n) => !q || `${n.name} ${n.home} ${n.district} ${n.kind}`.toLowerCase().includes(ql));
  const shown = cat === "billboards" || cat === "neighbours" ? [] : places.filter((p) => (cat === "all" || p.category === cat) && (!q || `${p.name} ${p.short} ${p.district} ${p.description}`.toLowerCase().includes(q.toLowerCase())));
  const dist = (p: Place) => (position ? Math.round(Math.hypot(p.door.x - position.x, p.door.z - position.z)) : null);

  // The 3D world becomes the map while this is open; closing restores your camera exactly.
  useEffect(() => {
    if (!in3d) return;
    world!.enterMapMode!(drawerInsets(true));
    return () => world!.exitMapMode?.();
  }, [in3d, world]);
  // Re-frame when the drawer opens/closes or the window changes size.
  useEffect(() => {
    if (!in3d) return;
    if (first.current) {
      first.current = false;
      return;
    }
    world!.setMapInsets?.(drawerInsets(drawer));
  }, [drawer, in3d, world]);
  useEffect(() => {
    if (!in3d) return;
    const onResize = () => world!.setMapInsets?.(drawerInsets(drawer));
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [drawer, in3d, world]);
  // Esc leaves the map (from anywhere except a field with text in it, which it clears first).
  useEffect(() => {
    if (!in3d) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const el = document.activeElement as HTMLInputElement | null;
      if (el?.id === "mapq" && el.value) return setQ("");
      onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [in3d, onClose]);
  // A search is counted once typing settles, with only the number of results (never the query text).
  useEffect(() => {
    if (!q.trim()) return;
    const t = setTimeout(() => trackUi("map.search", { results: shown.length }), 1200);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-arm only when the query changes
  }, [q]);

  const bodyRef = useRef<HTMLDivElement>(null);
  const select = (p: Place | null) => {
    setSel(p);
    setBoard(null);
    setNb(null);
    if (!p) return;
    // Show the place card (it sits at the top of the drawer), even when the pick was far down the list.
    bodyRef.current?.scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    audio.play("select");
    trackUi("map.select", { category: p.category });
    world?.previewDestination?.(p.door.x + 0.5, p.door.z + 0.5);
  };
  // Marker taps on the 3D map pick a place and bring the drawer back.
  useEffect(() => {
    if (!focusId) return;
    const id = focusId.split("#")[0]; // "#nonce" makes a repeat tap on the same pin count
    if (id?.startsWith("board:")) {
      const b = BOARDS[Number(id.slice(6))];
      if (b) {
        pickBoard(b);
        setDrawer(true);
      }
      return;
    }
    const p = places.find((x) => x.id === id || x.venue?.id === id);
    if (p) {
      select(p);
      setDrawer(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- react to new focus only
  }, [focusId]);

  const pickBoard = (b: Board) => {
    setSel(null);
    setNb(null);
    setBoard(b);
    bodyRef.current?.scrollTo({ top: 0 });
    audio.play("select");
    world?.previewDestination?.(b.x, b.z);
  };
  const pickNeighbour = (n: Neighbour) => {
    setSel(null);
    setBoard(null);
    setNb(n);
    bodyRef.current?.scrollTo({ top: 0 });
    audio.play("select");
    world?.previewDestination?.(n.door.x + 0.5, n.door.z + 0.5);
  };
  const body = (
    <>
      {board ? (
        <BoardCard board={board} now={world?.boardNow?.(board.slot) ?? null} onAdvertise={onAdvertise ? () => onAdvertise(board.slot) : undefined} onWalk={() => onWalk({ id: `board:${board.slot}`, name: board.name, short: board.name, district: "", category: "leisure", door: { x: Math.round(board.x), z: Math.round(board.z) }, enterable: false, description: "" })} onClear={() => setBoard(null)} />
      ) : nb ? (
        <NeighbourCard n={nb} onVisit={onVisit ? () => onVisit(nb) : undefined} onClear={() => setNb(null)} />
      ) : sel ? (
        <PlaceCard place={sel} distance={dist(sel)} outside={outside} onWalk={() => onWalk(sel)} onRide={() => onRide(sel)} onFly={sel.venue?.id === "airport" ? onFly : undefined} onClear={() => setSel(null)} />
      ) : (
        <p className="map-hint">Tap a pin on the map, or find a place below.</p>
      )}
      <div className="field map-search">
        <label htmlFor="mapq" className="sr-only">
          Search places
        </label>
        <div className="search">
          <Search size={16} aria-hidden="true" />
          <input id="mapq" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search places, areas, things to do" autoComplete="off" enterKeyHint="search" />
          {q && (
            <button className="icon-btn" onClick={() => setQ("")} aria-label="Clear search">
              <X size={15} />
            </button>
          )}
        </div>
      </div>
      <div className="chips map-chips" role="tablist" aria-label="Filter by type">
        {cats.map((k) => (
          <button key={k} className="chip" role="tab" aria-selected={cat === k} onClick={() => setCat(k)}>
            {k === "all" ? "All" : k === "billboards" ? "Billboards" : k === "neighbours" ? "Neighbours" : (CATEGORY_LABEL[k] ?? k)}
          </button>
        ))}
      </div>
      <ul className="place-list">
        {shown.map((p) => {
          const d = dist(p);
          const access = p.venue ? venueAccess(p.venue) : { kind: "inside" as const, label: "You can go inside" };
          return (
            <li key={p.id}>
              <button className={`place-row${sel?.id === p.id ? " selected" : ""}`} onClick={() => select(p)} aria-pressed={sel?.id === p.id}>
                <span className="row-ic" style={{ background: p.venue?.color ?? "#ea580c" }} aria-hidden="true">
                  <VenueIcon id={p.venue?.id ?? "home"} size={17} />
                </span>
                <span className="place-main">
                  <b>{p.short}</b>
                  <small>
                    {p.district}
                    {d !== null ? ` · ${distLabel(d)}` : ""}
                    {access.kind === "construction" ? " · under construction" : access.kind === "outdoor" ? " · open-air" : ""}
                  </small>
                </span>
                <ChevronRight size={16} aria-hidden="true" className="place-chev" />
              </button>
            </li>
          );
        })}
        {cat === "billboards" &&
          boardsShown.map((b) => (
            <li key={`b${b.slot}`}>
              <button className={`place-row${board?.slot === b.slot ? " selected" : ""}`} onClick={() => pickBoard(b)} aria-pressed={board?.slot === b.slot}>
                <span className="row-ic" style={{ background: "#c026d3" }} aria-hidden="true">
                  <Megaphone size={17} />
                </span>
                <span className="place-main">
                  <b>{b.name}</b>
                  <small>{world?.boardNow?.(b.slot)?.title ?? "Billboard"}</small>
                </span>
                <ChevronRight size={16} aria-hidden="true" className="place-chev" />
              </button>
            </li>
          ))}
        {cat === "neighbours" &&
          (neighbours === null ? (
            <li className="map-empty">Loading neighbours…</li>
          ) : neighboursShown.length === 0 ? (
            <li className="map-empty">No listed homes yet. Players choose to list their home in Settings → Privacy.</li>
          ) : (
            neighboursShown.map((n) => (
              <li key={n.userId}>
                <button className={`place-row${nb?.userId === n.userId ? " selected" : ""}`} onClick={() => pickNeighbour(n)} aria-pressed={nb?.userId === n.userId}>
                  <span className="row-ic" style={{ background: "#a16207" }} aria-hidden="true">
                    <House size={17} />
                  </span>
                  <span className="place-main">
                    <b>{n.name}</b>
                    <small>
                      {n.kind} · {n.district}
                      {n.canVisit ? (n.atHome ? " · home now" : " · away") : ""}
                    </small>
                  </span>
                  <ChevronRight size={16} aria-hidden="true" className="place-chev" />
                </button>
              </li>
            ))
          ))}
        {shown.length === 0 && cat !== "billboards" && cat !== "neighbours" && (
          <li className="map-empty">
            Nothing matches “{q}”. Try an area like Rumuola, or something to do, like <button className="link-btn" onClick={() => setQ("gym")}>gym</button>.
          </li>
        )}
      </ul>
      <ShareBox placeId={sel?.venue && sel.venue.id !== "home" ? sel.venue.id : null} placeName={sel?.venue && sel.venue.id !== "home" ? sel.short : null} outside={outside} />
    </>
  );

  // 2D fallback (no WebGL): a flat map inside an ordinary panel.
  if (!in3d) return <FlatMap places={shown} sel={sel} position={position} onPick={select} onClose={onClose} body={body} />;

  return (
    <div className="mapmode" role="dialog" aria-label="City map" data-drawer={drawer ? "open" : "closed"}>
      <div className="map-top">
        <button ref={closeRef} className="map-close" onClick={onClose} data-testid="map-close">
          <ArrowLeft size={17} aria-hidden="true" /> Back to the game
        </button>
      </div>
      <div className="map-tools" role="toolbar" aria-label="Map view">
        <button className="icon-btn" onClick={() => (trackUi("map.zoom", { dir: "in" }), world?.zoomBy?.(0.7))} aria-label="Zoom in" title="Zoom in">
          <Plus size={18} />
        </button>
        <button className="icon-btn" onClick={() => (trackUi("map.zoom", { dir: "out" }), world?.zoomBy?.(1.4))} aria-label="Zoom out" title="Zoom out">
          <Minus size={18} />
        </button>
        <hr />
        <button className="icon-btn" onClick={() => (trackUi("map.zoom", { dir: "fit" }), world?.fitCity?.())} aria-label="Show the whole city" title="Whole city">
          <Maximize2 size={17} />
        </button>
        {onLabels && (
          <button className="icon-btn" aria-pressed={labels} onClick={() => onLabels(!labels)} aria-label={labels ? "Hide place names" : "Show place names"} title={labels ? "Hide place names" : "Show place names"} data-testid="map-labels">
            <Tags size={17} />
          </button>
        )}
      </div>
      {!drawer && (
        <button className="map-reopen" onClick={() => setDrawer(true)} data-testid="map-places">
          <Search size={16} aria-hidden="true" /> {sel ? sel.short : "Places"}
        </button>
      )}
      <section className="map-drawer" aria-label="Places" hidden={!drawer} data-testid="map-drawer">
        <div className="map-drawer-head">
          <span className="panel-icon" aria-hidden="true" style={{ background: "#2563eb", color: "#fff" }}>
            <MapIcon size={18} />
          </span>
          <h2>
            Places
            <span className="sub">{places.length} places in the city</span>
          </h2>
          <button className="close-btn" onClick={() => setDrawer(false)} aria-label="Hide places (keeps the map open)" title="Hide places" data-testid="map-drawer-hide">
            <PanelRightClose size={18} aria-hidden="true" />
          </button>
        </div>
        <div className="map-drawer-body" ref={bodyRef}>{body}</div>
      </section>
    </div>
  );
}

function PlaceCard({ place, distance, outside, onWalk, onRide, onFly, onClear }: { place: Place; distance: number | null; outside: boolean; onWalk: () => void; onRide: () => void; onFly?: () => void; onClear: () => void }) {
  const access = place.venue ? venueAccess(place.venue) : { kind: "inside" as const, label: "Your home" };
  const hours = place.venue && access.kind !== "construction" ? openState(hoursFor(place.venue.id, place.venue.category), Date.now()) : null;
  const realness = place.venue?.realness;
  return (
    <section className="place-card" aria-label={place.name}>
      <div className="place-card-head">
        <span className="row-ic" style={{ background: place.venue?.color ?? "#ea580c" }} aria-hidden="true">
          <VenueIcon id={place.venue?.id ?? "home"} size={18} />
        </span>
        <div>
          <b>{place.name}</b>
          <small>
            {place.district}
            {distance !== null ? ` · ${distLabel(distance)}` : ""}
          </small>
        </div>
        <button className="icon-btn" onClick={onClear} aria-label="Clear selection">
          <X size={16} />
        </button>
      </div>
      <p className={`access ${access.kind}`}>{access.label}</p>
      {hours && (
        <p className={`place-hours${hours.open ? " open" : " closed"}`}>
          <Clock size={13} aria-hidden="true" /> {hours.label}
          <small> · game-world hours {hours.hours === "Open 24 hours" ? "" : hours.hours}</small>
        </p>
      )}
      {place.description && <p className="place-desc">{place.description}</p>}
      {realness && <p className="place-real">{realness === "real" ? "Named after a real place; details in the game are fictional." : realness === "inspired" ? "Inspired by a real place; layout and details are original." : "Fictional place."}</p>}
      <div className="place-actions">
        <button className="btn secondary" onClick={onWalk} disabled={access.kind === "construction"}>
          <Footprints size={16} aria-hidden="true" /> Walk
        </button>
        <button className="btn" onClick={onRide} disabled={access.kind === "construction"}>
          <Car size={16} aria-hidden="true" /> Ride
        </button>
        {onFly && (
          <button className="btn" onClick={onFly}>
            <Plane size={16} aria-hidden="true" /> Fly
          </button>
        )}
      </div>
      {distance !== null && outside && <small className="place-eta">{walkLabel(distance)} · the amber line shows the road route</small>}
    </section>
  );
}

function BoardCard({ board, now, onAdvertise, onWalk, onClear }: { board: Board; now: { player: LiveAd | null; title: string; line: string; advertiser: string } | null; onAdvertise?: () => void; onWalk: () => void; onClear: () => void }) {
  const url = now?.player?.url ?? null;
  let host = "";
  try {
    host = url ? new URL(url).hostname : "";
  } catch {
    host = "";
  }
  return (
    <section className="place-card" aria-label={board.name}>
      <div className="place-card-head">
        <span className="row-ic" style={{ background: "#c026d3" }} aria-hidden="true">
          <Megaphone size={18} />
        </span>
        <div>
          <b>{board.name}</b>
          <small>In-game billboard</small>
        </div>
        <button className="icon-btn" onClick={onClear} aria-label="Clear selection">
          <X size={16} />
        </button>
      </div>
      {now && (
        <div className="board-now">
          <small>Showing now{now.player ? ` · by ${now.player.advertiser}, until ${new Date(now.player.endsAt).toLocaleDateString("en-NG", { day: "numeric", month: "short" })}` : ` · ${now.advertiser}`}</small>
          <b>{now.title}</b>
          <span>{now.line}</span>
        </div>
      )}
      <div className="place-actions">
        <button className="btn secondary" onClick={onWalk}>
          <Footprints size={16} aria-hidden="true" /> Walk
        </button>
        {onAdvertise && (
          <button className="btn" onClick={onAdvertise}>
            <Megaphone size={16} aria-hidden="true" /> Advertise here
          </button>
        )}
      </div>
      {url && host && (
        <a className="link-btn small board-link" href={url} target="_blank" rel="noopener noreferrer nofollow">
          Visit {host} <ExternalLink size={13} aria-hidden="true" /> <small>(leaves PHLife)</small>
        </a>
      )}
      <small className="place-eta">Boards rotate every 20–45 seconds. Player ads are reviewed before they appear.</small>
    </section>
  );
}

function NeighbourCard({ n, onVisit, onClear }: { n: Neighbour; onVisit?: () => void; onClear: () => void }) {
  return (
    <section className="place-card" aria-label={`${n.name}'s home`}>
      <div className="place-card-head">
        <span className="row-ic" style={{ background: "#a16207" }} aria-hidden="true">
          <UsersRound size={18} />
        </span>
        <div>
          <b>{n.name}</b>
          <small>
            {n.kind} · {n.district}
          </small>
        </div>
        <button className="icon-btn" onClick={onClear} aria-label="Clear selection">
          <X size={16} />
        </button>
      </div>
      <p className={`access ${n.canVisit ? "inside" : "outdoor"}`}>
        {!n.canVisit ? (n.visitors === "nobody" ? "Not open to visitors" : "Friends only: add them as a friend to visit") : n.atHome ? "Home now: you can knock" : "Away right now: visits need them at home"}
      </p>
      <div className="place-actions">
        <button className="btn" disabled={!n.canVisit || !onVisit} onClick={onVisit}>
          <Footprints size={16} aria-hidden="true" /> {n.canVisit ? "Walk there to visit" : "Visit"}
        </button>
      </div>
    </section>
  );
}

function FlatMap({ places, sel, position, onPick, onClose, body }: { places: Place[]; sel: Place | null; position: { x: number; z: number } | null; onPick: (p: Place | null) => void; onClose: () => void; body: React.ReactNode }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const g = el.getContext("2d")!;
    const k = el.width / MAP_W;
    g.imageSmoothingEnabled = false;
    g.drawImage(base(), 0, 0, el.width, el.height);
    for (const p of places) {
      g.fillStyle = p === sel ? "#f59e0b" : (p.venue?.color ?? "#0f766e");
      g.beginPath();
      g.arc((p.door.x + 0.5) * k, (p.door.z + 0.5) * k, p === sel ? 7 : 4.5, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = "#fff";
      g.lineWidth = 1.5;
      g.stroke();
    }
    if (position) {
      g.fillStyle = "#2563eb";
      g.beginPath();
      g.arc(position.x * k, position.z * k, 6, 0, Math.PI * 2);
      g.fill();
    }
  }, [places, sel, position]);
  const pickAt = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const mx = ((e.clientX - r.left) / r.width) * MAP_W;
    const mz = ((e.clientY - r.top) / r.height) * MAP_H;
    let best: Place | null = null;
    let bd = 18;
    for (const p of places) {
      const d = Math.hypot(p.door.x - mx, p.door.z - mz);
      if (d < bd) [bd, best] = [d, p];
    }
    onPick(best);
  };
  return (
    <Panel title="Map" subtitle="Tap a pin or pick a place" icon={<MapIcon size={20} />} tone="#2563eb" onClose={onClose}>
      <canvas ref={canvas} width={MAP_W} height={MAP_H} className="city-map" onClick={pickAt} aria-label="City map. Use the list below to choose a place." />
      {body}
    </Panel>
  );
}
