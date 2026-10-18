import { describe, expect, it } from "vitest";
import { HELP_TOPICS, PH_DIALOGUE, PH_SLANG, phLine } from "../src";

describe("PH talk dictionary", () => {
  it("keeps every supplied term and meaning", () => {
    expect(PH_SLANG).toHaveLength(32);
    const by = Object.fromEntries(PH_SLANG.map((t) => [t.term, t.meaning]));
    expect(by["Kabulas / Rubber"]).toBe("Money");
    expect(by["Shenkes / Bani / Kpalas"]).toBe("Refer to a girl");
    expect(by["I dey H"]).toBe("I am hungry");
    expect(by["411"]).toBe("The plan or details of the plan");
    expect(by["Akada"]).toBe("City, town, or district");
    for (const t of PH_SLANG) expect(t.example.length, t.term).toBeGreaterThan(5);
  });
  it("has sample dialogue for everyday situations and explains itself in Help", () => {
    for (const s of ["meeting", "location", "food", "plan", "money", "leave"] as const) expect(PH_DIALOGUE[s].length).toBeGreaterThan(0);
    expect(phLine("food", 3)).toBe(phLine("food", 3));
    expect(HELP_TOPICS.find((t) => t.id === "ph-talk")!.a).toContain("Wida: what's up?");
  });
  it("uses every supplied term in at least one line of dialogue (in context, not just the glossary)", () => {
    const said = Object.values(PH_DIALOGUE).flat().join(" ").toLowerCase();
    for (const t of PH_SLANG) {
      const forms = t.term.split(" / ").map((f) => f.toLowerCase());
      expect(forms.some((f) => new RegExp(`(^|[^a-z])${f.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z]|$)`).test(said)), t.term).toBe(true);
    }
  });
});
