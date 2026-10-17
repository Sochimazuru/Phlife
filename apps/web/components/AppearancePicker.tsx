"use client";

import { ACCESSORIES, BODY_TYPES, FACE_STYLES, HAIR_COLORS, HAIR_STYLES, SKIN_TONES, type Appearance } from "@phlife/shared";

const FACE_LABELS: Record<string, string> = { calm: "Calm", bright: "Bright", bold: "Bold" };
const ACC_LABELS: Record<string, string> = { none: "None", glasses: "Glasses", cap: "Cap", earrings: "Earrings", chain: "Chain" };
const HAIR_LABELS: Record<string, string> = { lowcut: "Low cut", afro: "Afro", braids: "Braids", bun: "Bun", bald: "Clean shave", twists: "Twists", locs: "Locs", curls: "Curls" };

/** Build, skin, hair, face and accessory choices (used by the creator and the in-game mirror). */
export function AppearanceFields({ look, onChange }: { look: Appearance; onChange: (a: Appearance) => void }) {
  const set = (patch: Partial<Appearance>) => onChange({ ...look, ...patch });
  return (
    <>
      <fieldset>
        <legend>Body</legend>
        <div className="chips" role="radiogroup" aria-label="Body">
          {BODY_TYPES.map((b, i) => (
            <button type="button" key={b} className="chip" role="radio" aria-checked={look.body === b} onClick={() => set({ body: b })}>
              Build {i + 1}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>Skin tone</legend>
        <div className="swatches" role="radiogroup" aria-label="Skin tone">
          {SKIN_TONES.map((s, i) => (
            <button type="button" key={s} className="swatch" role="radio" aria-checked={look.skin === s} aria-label={`Skin tone ${i + 1}`} style={{ background: s }} onClick={() => set({ skin: s })} />
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>Hair</legend>
        <div className="chips" role="radiogroup" aria-label="Hair style">
          {HAIR_STYLES.map((h) => (
            <button type="button" key={h} className="chip" role="radio" aria-checked={look.hair === h} onClick={() => set({ hair: h })}>
              {HAIR_LABELS[h] ?? h}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>Hair colour</legend>
        <div className="swatches" role="radiogroup" aria-label="Hair colour">
          {HAIR_COLORS.map((c, i) => (
            <button type="button" key={c} className="swatch" role="radio" aria-checked={look.hairColor === c} aria-label={`Hair colour ${i + 1}`} style={{ background: c }} onClick={() => set({ hairColor: c })} />
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>Face</legend>
        <div className="chips" role="radiogroup" aria-label="Face style">
          {FACE_STYLES.map((f) => (
            <button type="button" key={f} className="chip" role="radio" aria-checked={(look.face ?? "calm") === f} onClick={() => set({ face: f })}>
              {FACE_LABELS[f] ?? f}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>Accessory</legend>
        <div className="chips" role="radiogroup" aria-label="Accessory">
          {ACCESSORIES.map((a) => (
            <button type="button" key={a} className="chip" role="radio" aria-checked={(look.accessory ?? "none") === a} onClick={() => set({ accessory: a })}>
              {ACC_LABELS[a] ?? a}
            </button>
          ))}
        </div>
      </fieldset>
    </>
  );
}
