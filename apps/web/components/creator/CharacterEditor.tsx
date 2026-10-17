"use client";

import { Check } from "lucide-react";
import { useMemo } from "react";
import {
  ACCESSORY_ITEMS,
  BODY_BUILDS,
  BODY_LABELS,
  BOTTOMS,
  BOTTOM_COLORS,
  BUILD_LABELS,
  CAP_BLOCKED_HAIR,
  DENIM_COLORS,
  HAIR_COLORS,
  HAIR_LABELS,
  HAIR_STYLES,
  SKIN_TONES,
  TOPS,
  TOP_COLORS,
  normaliseAccessories,
  type AccessorySlot,
  type Appearance,
} from "@phlife/shared";

export type EditorStep = "body" | "hair" | "clothes" | "extras";
export const EDITOR_STEPS: { id: EditorStep; label: string; title: string; note: string }[] = [
  { id: "body", label: "Body", title: "Who's moving to PH?", note: "A body, a build and a skin tone. Everything here can be changed later at your mirror." },
  { id: "hair", label: "Hair", title: "Hair and face", note: "Styles are fitted to your head, so what you see is what walks around the city." },
  { id: "clothes", label: "Clothes", title: "What you're wearing", note: "Pick a top and something for your legs. Shop outfits you buy later go over these." },
  { id: "extras", label: "Extras", title: "Finishing touches", note: "One item per place: a pair of glasses, a cap, earrings, a chain, a watch." },
];
/** Each step's stage colour comes from the city's own painted plaster (palette.ts WALLS). */
export const STEP_FIELD: Record<EditorStep, string> = { body: "#f4cfa9", hair: "#cde6d3", clothes: "#f3dc96", extras: "#cde0ee" };

export const DEFAULT_LOOK: Appearance = {
  body: "a",
  build: "regular",
  skin: SKIN_TONES[2],
  hair: "lowcut",
  hairColor: HAIR_COLORS[0],
  face: "calm",
  top: "tee",
  topColor: "#2563a8",
  bottom: "trousers",
  bottomColor: BOTTOM_COLORS[0],
  accessories: [],
};

const thumb = (id: string) => `/assets/wardrobe/${id}.webp`;
const COLOUR_NAMES: Record<string, string> = {
  "#f4f1ea": "Off-white", "#1f2937": "Charcoal", "#2563a8": "Blue", "#0f766e": "Teal", "#b91c1c": "Red", "#d97706": "Amber", "#7c3aed": "Purple", "#6b7f3a": "Olive",
  "#334155": "Slate", "#78593a": "Brown", "#4b5d3a": "Khaki", "#d6cbb5": "Stone", "#5b1e1e": "Maroon",
  "#2b4a75": "Mid wash", "#1e2f4d": "Dark wash", "#5b7fa8": "Light wash", "#2a2a2e": "Black denim",
  "#111111": "Black", "#3b2314": "Dark brown", "#6b4423": "Brown", "#b45309": "Auburn",
};
const BROWS = [
  { id: "calm", label: "Natural" },
  { id: "bright", label: "Arched" },
  { id: "bold", label: "Full" },
] as const;
const SLOT_LABELS: Record<AccessorySlot, string> = { eyes: "Eyes", head: "Head", ears: "Ears", neck: "Neck", wrist: "Wrist" };

function Swatches({ label, colours, value, onPick }: { label: string; colours: readonly string[]; value: string | undefined; onPick: (c: string) => void }) {
  return (
    <div className="ed-row">
      <span className="ed-label" id={`sw-${label}`}>
        {label}
        <span className="ed-value">{value ? COLOUR_NAMES[value] ?? "" : ""}</span>
      </span>
      <div className="ed-swatches" role="radiogroup" aria-labelledby={`sw-${label}`}>
        {colours.map((c) => (
          <button key={c} type="button" className="ed-swatch" role="radio" aria-checked={value === c} aria-label={COLOUR_NAMES[c] ?? c} style={{ background: c }} onClick={() => onPick(c)}>
            {value === c && <Check size={16} aria-hidden="true" />}
          </button>
        ))}
      </div>
    </div>
  );
}

function Tiles<T extends string>({ label, items, value, onPick, size = "m" }: { label: string; items: { id: T; name: string; img?: string; disabled?: string }[]; value: T | undefined; onPick: (id: T) => void; size?: "m" | "s" }) {
  return (
    <div className="ed-row">
      <span className="ed-label" id={`t-${label}`}>
        {label}
      </span>
      <div className={`ed-tiles ${size}`} role="radiogroup" aria-labelledby={`t-${label}`}>
        {items.map((it) => (
          <button
            key={it.id}
            type="button"
            className="ed-tile"
            role="radio"
            aria-checked={value === it.id}
            aria-disabled={it.disabled ? true : undefined}
            title={it.disabled}
            onClick={() => !it.disabled && onPick(it.id)}
          >
            {it.img ? <img src={it.img} alt="" width={96} height={96} loading="lazy" decoding="async" /> : <span className="ed-none" aria-hidden="true" />}
            <span className="ed-name">{it.name}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function Segments<T extends string>({ label, items, value, onPick }: { label: string; items: { id: T; name: string }[]; value: T | undefined; onPick: (id: T) => void }) {
  return (
    <div className="ed-row">
      <span className="ed-label" id={`s-${label}`}>
        {label}
      </span>
      <div className="ed-segments" role="radiogroup" aria-labelledby={`s-${label}`}>
        {items.map((it) => (
          <button key={it.id} type="button" role="radio" aria-checked={value === it.id} onClick={() => onPick(it.id)}>
            {it.name}
          </button>
        ))}
      </div>
    </div>
  );
}

/** The appearance choices for one creator step. Every option is a real item the 3D character wears. */
export function CharacterEditor({ step, look, onChange }: { step: EditorStep; look: Appearance; onChange: (a: Appearance) => void }) {
  const set = (patch: Partial<Appearance>) => {
    const next = { ...look, ...patch };
    // Keep the look valid: no cap over full hair, no beard on the female body.
    next.accessories = normaliseAccessories(next.accessories ?? [], next.hair);
    if (next.body === "b") next.facialHair = "none";
    onChange(next);
  };
  const sex = look.body === "b" ? "b" : "a";
  const bottom = BOTTOMS.find((b) => b.id === look.bottom) ?? BOTTOMS[2]!;
  const accessories = useMemo(() => look.accessories ?? [], [look.accessories]);
  const bySlot = useMemo(() => {
    const out = new Map<AccessorySlot, string>();
    for (const id of accessories) {
      const it = ACCESSORY_ITEMS.find((a) => a.id === id);
      if (it) out.set(it.slot, id);
    }
    return out;
  }, [accessories]);

  if (step === "body")
    return (
      <>
        <Tiles
          label="Body"
          items={(["a", "b"] as const).map((b) => ({ id: b, name: BODY_LABELS[b], img: thumb(b === "a" ? "hair-a-lowcut" : "hair-b-parted") }))}
          value={sex}
          onPick={(body) => set({ body })}
        />
        <Segments label="Build" items={BODY_BUILDS.map((b) => ({ id: b, name: BUILD_LABELS[b] }))} value={(look.build as (typeof BODY_BUILDS)[number]) ?? "regular"} onPick={(build) => set({ build })} />
        <Swatches label="Skin tone" colours={SKIN_TONES} value={look.skin} onPick={(skin) => set({ skin })} />
      </>
    );

  if (step === "hair")
    return (
      <>
        <Tiles label="Hairstyle" items={HAIR_STYLES.map((h) => ({ id: h, name: HAIR_LABELS[h] ?? h, img: thumb(`hair-${sex}-${h}`) }))} value={look.hair} onPick={(hair) => set({ hair })} />
        <Swatches label="Hair colour" colours={HAIR_COLORS} value={look.hairColor} onPick={(hairColor) => set({ hairColor })} />
        <Segments label="Brows" items={BROWS.map((b) => ({ id: b.id, name: b.label }))} value={(look.face as "calm") ?? "calm"} onPick={(face) => set({ face })} />
        {sex === "a" && (
          <Tiles
            label="Facial hair"
            size="s"
            items={[
              { id: "none", name: "Clean" },
              { id: "beard", name: "Beard", img: thumb("hair-a-beard") },
            ]}
            value={look.facialHair === "beard" ? "beard" : "none"}
            onPick={(facialHair) => set({ facialHair })}
          />
        )}
      </>
    );

  if (step === "clothes")
    return (
      <>
        <Tiles label="Top" items={TOPS.map((t) => ({ id: t.id, name: t.name, img: thumb(`top-${t.id}`) }))} value={look.top ?? "tee"} onPick={(top) => set({ top })} />
        <Swatches label="Top colour" colours={TOP_COLORS} value={look.topColor} onPick={(topColor) => set({ topColor })} />
        <Tiles
          label="Shorts"
          size="s"
          items={BOTTOMS.filter((b) => b.category === "shorts").map((b) => ({ id: b.id, name: b.name, img: thumb(`bottom-${b.id}`) }))}
          value={look.bottom}
          onPick={(id) => set({ bottom: id, bottomColor: DENIM_COLORS.includes(look.bottomColor as (typeof DENIM_COLORS)[number]) ? BOTTOM_COLORS[0] : look.bottomColor })}
        />
        <Tiles
          label="Trousers, jeans and joggers"
          size="s"
          items={BOTTOMS.filter((b) => b.category === "bottoms").map((b) => ({ id: b.id, name: b.name, img: thumb(`bottom-${b.id}`) }))}
          value={look.bottom}
          onPick={(id) =>
            set({ bottom: id, bottomColor: id === "jeans" ? (DENIM_COLORS.includes(look.bottomColor as (typeof DENIM_COLORS)[number]) ? look.bottomColor : DENIM_COLORS[0]) : DENIM_COLORS.includes(look.bottomColor as (typeof DENIM_COLORS)[number]) ? BOTTOM_COLORS[0] : look.bottomColor })
          }
        />
        <Swatches label={bottom.id === "jeans" ? "Denim" : `${bottom.name} colour`} colours={bottom.id === "jeans" ? DENIM_COLORS : BOTTOM_COLORS} value={look.bottomColor} onPick={(bottomColor) => set({ bottomColor })} />
      </>
    );

  const capBlocked = CAP_BLOCKED_HAIR.includes(look.hair);
  return (
    <>
      {(["eyes", "head", "ears", "neck", "wrist"] as const).map((slot) => (
        <Tiles
          key={slot}
          label={SLOT_LABELS[slot]}
          size="s"
          items={[
            { id: "none", name: "None" },
            ...ACCESSORY_ITEMS.filter((a) => a.slot === slot).map((a) => ({
              id: a.id,
              name: a.name,
              img: thumb(`acc-${a.id}`),
              disabled: a.id === "cap" && capBlocked ? `A cap won't sit over ${HAIR_LABELS[look.hair]?.toLowerCase() ?? "this hairstyle"}. Choose a shorter style to wear one.` : undefined,
            })),
          ]}
          value={bySlot.get(slot) ?? "none"}
          onPick={(id) => set({ accessories: [...accessories.filter((x) => ACCESSORY_ITEMS.find((a) => a.id === x)?.slot !== slot), ...(id === "none" ? [] : [id])] })}
        />
      ))}
      {capBlocked && <p className="ed-note">Caps aren&apos;t available with {HAIR_LABELS[look.hair]?.toLowerCase()}: the cap would sit on top of the hair.</p>}
    </>
  );
}
