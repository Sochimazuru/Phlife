// The one mapping between protocol positions (world pixels, TILE per metre, y = south) and the
// renderer's metre space (x east, y up, z south). Everything 3D goes through these helpers.
import { TILE } from "@phlife/shared";

export const pxToM = (px: number) => px / TILE;
export const mToPx = (m: number) => m * TILE;

/** Ground height of walkable land and of the water surface, in metres. */
export const LAND_Y = 0;
export const WATER_Y = -0.9;
/** Raised kerb/sidewalk height. */
export const KERB_H = 0.16;
