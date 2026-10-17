import { describe, expect, it } from "vitest";
import { KEKE_HOME_TO_GYM, VENUES, WORLD, buildRoadGraph, rideFare, routeBetween } from "../src";

describe("welcome-page figures", () => {
  it("quotes the real keke fare from your first room to the gym", () => {
    const door = (id: string) => {
      const v = VENUES.find((x) => x.id === id)!;
      return { x: v.door.x + 0.5, z: v.door.y + 0.5 };
    };
    const route = routeBetween(buildRoadGraph(WORLD), door("home"), door("gym"))!;
    expect(rideFare("keke", route.length)).toBe(KEKE_HOME_TO_GYM);
  });
});
