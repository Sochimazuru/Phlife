// The starter home is ready to live in: a bed is built in, and every player is given a gas cooker (the real
// Cook action), a toilet and wash basin in a bathroom corner, and a small dining table and chair. They are
// ordinary placed furniture, positioned with the same rules as player placement (inside the walls, clear of
// the door, the activity spots and other furniture), so they can be moved like anything else. Given once per
// character; existing players receive them the next time their home loads.
import { INTERIORS, furnitureById, placementProblem, type InteriorDef } from "@phlife/shared";
import type { Db } from "../db/adapter";

/** What a new home gets, with preferred spots for the starter self-con (other homes search for a free spot). */
export const STARTER_KIT: { itemId: string; prefer: Record<string, { x: number; z: number; rot: number }> }[] = [
  { itemId: "stove", prefer: { home_selfcon: { x: 6, z: 1.5, rot: 0 } } },
  { itemId: "toilet", prefer: { home_selfcon: { x: 1.5, z: 5.5, rot: 90 } } },
  { itemId: "basin", prefer: { home_selfcon: { x: 1.5, z: 4.5, rot: 90 } } },
  { itemId: "table", prefer: { home_selfcon: { x: 7, z: 5.5, rot: 0 } } },
  { itemId: "dining_chair", prefer: { home_selfcon: { x: 5.75, z: 5.5, rot: 90 } } },
];

type Placed = { model: string; x: number; z: number; rot: number };

/** First spot (preferred, then a 0.5 m scan from the back wall) where the item fits; null if none. */
function spotFor(def: InteriorDef, existing: Placed[], itemId: string, prefer?: { x: number; z: number; rot: number }): Placed | null {
  const model = furnitureById(itemId)!.model;
  if (prefer && !placementProblem(def, existing, { model, ...prefer })) return { model, ...prefer };
  for (let z = 1.5; z <= def.d - 1.5; z += 0.5)
    for (let x = 1.5; x <= def.w - 1.5; x += 0.5)
      for (const rot of [0, 90, 180, 270])
        if (!placementProblem(def, existing, { model, x, z, rot })) return { model, x, z, rot };
  return null;
}

/** Give the starter amenities once (idempotent under concurrency: the flag is claimed first, in one transaction). */
export async function ensureStarterKit(db: Db, userId: string, homeKey: string, interiorId: string): Promise<boolean> {
  const def = INTERIORS[interiorId];
  // The rented starter room only: a bought or rented property comes as it is.
  if (!def || homeKey !== "room") return false;
  return db.tx(async (q) => {
    const claimed = await q.query("UPDATE characters SET starter_kit_at = now() WHERE user_id = $1 AND starter_kit_at IS NULL RETURNING user_id", [userId]);
    if (!claimed.length) return false;
    const rows = await q.query<{ item_id: string; x: number; z: number; rot: number }>("SELECT item_id, x, z, rot FROM furniture WHERE user_id = $1 AND home_key = $2", [userId, homeKey]);
    const existing: Placed[] = rows.flatMap((r) => {
      const it = furnitureById(r.item_id);
      return it ? [{ model: it.model, x: Number(r.x), z: Number(r.z), rot: Number(r.rot) }] : [];
    });
    const have = new Set(rows.map((r) => r.item_id));
    for (const k of STARTER_KIT) {
      if (have.has(k.itemId)) continue; // already bought one: don't double up
      const s = spotFor(def, existing, k.itemId, k.prefer[interiorId]);
      if (!s) continue;
      await q.query("INSERT INTO furniture (user_id, home_key, item_id, x, z, rot) VALUES ($1, $2, $3, $4, $5, $6)", [userId, homeKey, k.itemId, s.x, s.z, s.rot]);
      existing.push(s);
    }
    return true;
  });
}
