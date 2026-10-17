import { describe, expect, it } from "vitest";
import { ACCESSORY_ITEMS, BOTTOMS, CAP_BLOCKED_HAIR, HAIR_LABELS, HAIR_STYLES, OUTFITS, TOPS, normaliseAccessories, resolveLook, type Appearance } from "../src";

const base: Appearance = { body: "a", skin: "#5c3a24", hair: "lowcut", hairColor: "#111111" };

describe("wardrobe", () => {
  it("fills in a complete look for older characters (no clothing fields)", () => {
    const l = resolveLook(base);
    expect(l).toMatchObject({ body: "a", build: "regular", top: "tee", bottom: "trousers", facialHair: "none", accessories: [] });
    expect(resolveLook({ ...base, body: "b" }).bottom).toBe("jeans");
    // The legacy single accessory still shows.
    expect(resolveLook({ ...base, accessory: "glasses" }).accessories).toEqual(["glasses"]);
  });

  it("offers every clothing category with real items", () => {
    expect(TOPS.length).toBeGreaterThanOrEqual(4);
    expect(BOTTOMS.filter((b) => b.category === "shorts").length).toBeGreaterThanOrEqual(2);
    expect(BOTTOMS.filter((b) => b.category === "bottoms").map((b) => b.id)).toEqual(expect.arrayContaining(["trousers", "jeans", "joggers"]));
    for (const h of HAIR_STYLES) expect(HAIR_LABELS[h]).toBeTruthy();
  });

  it("keeps one accessory per slot and never a cap over full hair", () => {
    expect(normaliseAccessories(["glasses", "sunglasses", "watch"], "lowcut")).toEqual(["sunglasses", "watch"]);
    for (const h of CAP_BLOCKED_HAIR) expect(normaliseAccessories(["cap"], h)).toEqual([]);
    expect(normaliseAccessories(["cap"], "lowcut")).toEqual(["cap"]);
    expect(normaliseAccessories(["crown"], "lowcut")).toEqual([]);
    const slots = ACCESSORY_ITEMS.map((a) => a.slot);
    expect(new Set(normaliseAccessories(ACCESSORY_ITEMS.map((a) => a.id), "lowcut").map((id) => slots[ACCESSORY_ITEMS.findIndex((a) => a.id === id)])).size).toBe(5);
  });

  it("beards only on the male body", () => {
    expect(resolveLook({ ...base, facialHair: "beard" }).facialHair).toBe("beard");
    expect(resolveLook({ ...base, body: "b", facialHair: "beard" }).facialHair).toBe("none");
  });

  it("shows bought shop outfits over the created clothes", () => {
    const own = { ...base, top: "polo", topColor: "#0f766e", bottom: "shorts" };
    expect(resolveLook(own, "plain_tee")).toMatchObject({ top: "polo", bottom: "shorts", topColor: "#0f766e" });
    const hivis = OUTFITS.find((o) => o.id === "hivis")!;
    expect(resolveLook(own, "hivis")).toMatchObject({ top: "tee", bottom: "trousers", topPattern: "hivis", topColor: hivis.top });
    expect(resolveLook(own, "ankara_shirt")).toMatchObject({ top: "shirt", topPattern: "ankara" });
  });
});
