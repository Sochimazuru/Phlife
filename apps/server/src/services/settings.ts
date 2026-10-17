// Player settings. Privacy settings (who may message you, whether your home is listed, who may visit) are
// enforced by the server wherever they matter; interface preferences (theme, graphics, camera, wallpaper)
// are stored here so they follow the account to other devices. The account value wins over a stale local copy.
import { z } from "zod";
import { CAMERA_MODES, GRAPHICS, NOTIFY_KEYS, THEME_MODES, WALLPAPERS, type PlayerSettings, type WallpaperId } from "@phlife/shared";
import type { Queryable } from "../db/adapter";

const Prefs = z
  .object({
    theme: z.enum(THEME_MODES).optional(),
    graphics: z.enum(GRAPHICS).optional(),
    camera: z.enum(CAMERA_MODES).optional(),
    wallpaper: z.enum(WALLPAPERS.map((w) => w.id) as unknown as [WallpaperId, ...WallpaperId[]]).optional(),
    tourDone: z.boolean().optional(),
  })
  .strict();

export const SettingsInput = z
  .object({
    dmPolicy: z.enum(["everyone", "friends"]).optional(),
    homeListed: z.boolean().optional(),
    visitors: z.enum(["nobody", "friends", "everyone"]).optional(),
    notify: z.object(Object.fromEntries(NOTIFY_KEYS.map((k) => [k, z.boolean().optional()]))).strict().optional(),
    prefs: Prefs.optional(),
  })
  .strict();

type Row = { dm_policy: string; home_listed: boolean; visitors: string; notify: unknown; prefs: unknown };
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" ? (v as Record<string, unknown>) : typeof v === "string" ? JSON.parse(v) : {});

export const DEFAULT_SETTINGS: PlayerSettings = { dmPolicy: "everyone", homeListed: false, visitors: "friends", notify: {}, prefs: {} };

function toDTO(r: Row | undefined): PlayerSettings {
  if (!r) return { ...DEFAULT_SETTINGS, notify: {}, prefs: {} };
  return {
    dmPolicy: r.dm_policy as PlayerSettings["dmPolicy"],
    homeListed: Boolean(r.home_listed),
    visitors: r.visitors as PlayerSettings["visitors"],
    notify: obj(r.notify) as PlayerSettings["notify"],
    prefs: obj(r.prefs) as PlayerSettings["prefs"],
  };
}

export async function getSettings(q: Queryable, userId: string): Promise<PlayerSettings> {
  const [r] = await q.query<Row>("SELECT dm_policy, home_listed, visitors, notify, prefs FROM user_settings WHERE user_id = $1", [userId]);
  return toDTO(r);
}

export async function updateSettings(q: Queryable, userId: string, input: z.infer<typeof SettingsInput>): Promise<PlayerSettings> {
  const cur = await getSettings(q, userId);
  const next: PlayerSettings = {
    dmPolicy: input.dmPolicy ?? cur.dmPolicy,
    homeListed: input.homeListed ?? cur.homeListed,
    visitors: input.visitors ?? cur.visitors,
    notify: { ...cur.notify, ...(input.notify ?? {}) },
    prefs: { ...cur.prefs, ...(input.prefs ?? {}) },
  };
  await q.query(
    `INSERT INTO user_settings (user_id, dm_policy, home_listed, visitors, notify, prefs, updated_at) VALUES ($1, $2, $3, $4, $5, $6, now())
     ON CONFLICT (user_id) DO UPDATE SET dm_policy = $2, home_listed = $3, visitors = $4, notify = $5, prefs = $6, updated_at = now()`,
    [userId, next.dmPolicy, next.homeListed, next.visitors, JSON.stringify(next.notify), JSON.stringify(next.prefs)],
  );
  return next;
}
