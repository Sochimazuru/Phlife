// The full playable city: the original New Creek district placed south of the East–West Road, plus the
// expansion districts. This is the single world definition used by the server, path-finding and renderer.
import * as E from "./east";
import * as X from "./expansion";
import * as SO from "./south";
import { translateWorld } from "./geometry";
import { NEW_CREEK } from "./newCreek";
import type { WorldDef } from "./types";

/** New Creek's local origin inside the city. */
export const NEW_CREEK_OFFSET = { x: 0, z: 260 } as const;

const core = translateWorld(NEW_CREEK, NEW_CREEK_OFFSET.x, NEW_CREEK_OFFSET.z);

export const PH_WORLD: WorldDef = {
  name: "PHLife city",
  width: E.EAST_WIDTH,
  depth: SO.SOUTH_DEPTH,
  spawn: core.spawn,
  zones: [...core.zones, ...X.zones, ...E.zones, ...SO.zones],
  roads: [...core.roads, ...X.roads, ...E.roads, ...SO.roads],
  lots: [...core.lots, ...X.lots, ...E.lots, ...SO.lots],
  walls: [...core.walls, ...X.walls, ...E.walls, ...SO.walls],
  props: [...core.props, ...X.props, ...E.props, ...SO.props],
  billboards: [...core.billboards, ...X.billboards, ...E.billboards, ...SO.billboards],
  scatter: [...core.scatter, ...X.scatter, ...E.scatter, ...SO.scatter],
  venues: [...core.venues, ...X.venues, ...E.venues, ...SO.venues],
  // South districts first where they overlap (Aba Road South sits inside Old GRA's rectangle).
  districts: [...core.districts, ...X.districts, ...E.districts, ...SO.districts.filter((d) => d.id === "abasouth"), ...SO.districts.filter((d) => d.id !== "abasouth")],
  flyovers: X.flyovers,
  helipads: X.helipads,
  airport: X.airport,
};
