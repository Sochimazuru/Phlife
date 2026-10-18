import { describe, expect, it } from "vitest";
import { LIFE_PATHS, STARTER_WORK, VENUES, occupation, statusLine, suggestPath, workTitles } from "../src";

// Real answer sets a player could give; each should land on a different, fitting path.
const PROFILES: [string, Record<string, string>][] = [
  ["professional", { weekend: "reading", money: "salary", learning: "work", spotlight: "behind", pace: "steady" }],
  ["student", { weekend: "reading", money: "salary", learning: "study", spotlight: "quiet", pace: "chill" }],
  ["entrepreneur", { weekend: "selling", money: "own", learning: "work", spotlight: "behind", pace: "fast" }],
  ["creator", { weekend: "creating", money: "audience", learning: "both", spotlight: "online", pace: "chill" }],
  ["entertainer", { weekend: "out", money: "audience", learning: "both", spotlight: "love", pace: "chill" }],
  ["hustler", { weekend: "selling", money: "mix", learning: "both", spotlight: "behind", pace: "fast" }],
];

describe("life paths from onboarding answers", () => {
  it("gives different, fitting paths for different answer sets (from the answers alone)", () => {
    for (const [want, answers] of PROFILES) expect(suggestPath(answers).path, want).toBe(want);
    expect(new Set(PROFILES.map(([, a]) => suggestPath(a).path)).size).toBe(LIFE_PATHS.length);
  });
  it("suggests starter work that exists for every path, Yard Assistant shifts for professionals", () => {
    for (const p of LIFE_PATHS) {
      expect(STARTER_WORK[p.id].length).toBeGreaterThan(0);
      for (const s of STARTER_WORK[p.id]) expect(VENUES.some((v) => v.id === s.venue), s.venue).toBe(true);
    }
    expect(STARTER_WORK.professional[0]!.venue).toBe("yard");
  });
});

describe("occupation is work actually done, kept apart from the path", () => {
  const none = { employee: 0, freelance: 0, business: 0 };
  it("a newcomer has no job, whatever their path (no universal Yard Assistant)", () => {
    expect(occupation(none)).toBeNull();
    expect(workTitles(none)).toEqual([]);
    expect(statusLine(none, "creator")).toBe("New in PH · Creator path");
    expect(statusLine(none, "professional")).toBe("New in PH · Professional path");
    expect(statusLine(none, null)).toBe("New in PH");
  });
  it("names the work you've put the most into", () => {
    expect(occupation({ ...none, employee: 20 })).toBe("Yard Assistant, Logistics Yard");
    expect(occupation({ employee: 120, freelance: 30, business: 0 })).toBe("Dispatch Clerk, Logistics Yard");
    expect(occupation({ employee: 20, freelance: 90, business: 0 })).toMatch(/^Freelancer, level \d$/);
    expect(statusLine({ ...none, business: 40 }, "creator")).toMatch(/^Bole stand owner/);
  });
});
