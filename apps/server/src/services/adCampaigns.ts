// My Ads: players rent in-world billboards with game money. Text-only creatives (title, one line, a colour
// from a fixed palette) and an optional https link; every campaign is reviewed by an admin before it shows.
// The fee is taken once (idempotent per request id) and refunded if the campaign is rejected or cancelled
// before review. Nothing here is real advertising or real billing.
import { z } from "zod";
import { AD_MARKET, WORLD, adUrlProblem, filterChat } from "@phlife/shared";
import type { Db, Queryable } from "../db/adapter";
import { GameError } from "../errors";
import { loadCharacter, saveCharacter } from "./character";
import { post } from "./ledger";

const RequestId = z.string().min(8).max(64).regex(/^[A-Za-z0-9_-]+$/);
const colours = AD_MARKET.colours.map((c) => c.id) as unknown as [string, ...string[]];

export const AdCreateInput = z
  .object({
    board: z.number().int().min(0).max(WORLD.billboards.length - 1),
    title: z.string().trim().min(2).max(28),
    line: z.string().trim().min(2).max(60),
    colour: z.enum(colours),
    url: z.string().trim().max(200).optional(),
    days: z.number().int().min(1).max(AD_MARKET.maxDays),
    requestId: RequestId,
  })
  .strict();
export const AdIdInput = z.object({ id: z.string().uuid() }).strict();
export const AdReviewInput = z.object({ id: z.string().uuid(), approve: z.boolean(), note: z.string().trim().max(300).optional() }).strict();

const MAX_OPEN = 3;

function cleanText(s: string, what: string) {
  const f = filterChat(s);
  if (!f.ok) throw new GameError("bad_text", f.reason === "link" ? `Put links in the link field, not the ${what}.` : f.reason === "contact" ? `Phone numbers aren't allowed in the ${what}.` : `Check the ${what}.`);
  if (f.text.includes("*")) throw new GameError("bad_text", `Please keep the ${what} polite.`);
  return f.text;
}

type Row = Record<string, unknown>;
const dto = (r: Row) => ({
  id: String(r.id),
  board: Number(r.board),
  title: String(r.title),
  line: String(r.line),
  colour: String(r.colour),
  url: (r.url as string | null) ?? null,
  days: Number(r.days),
  cost: Number(r.cost),
  status: String(r.status),
  reviewNote: (r.review_note as string | null) ?? null,
  startsAt: r.starts_at ? new Date(String(r.starts_at)).toISOString() : null,
  endsAt: r.ends_at ? new Date(String(r.ends_at)).toISOString() : null,
  createdAt: new Date(String(r.created_at)).toISOString(),
});

export async function createAd(db: Db, userId: string, input: z.infer<typeof AdCreateInput>) {
  const title = cleanText(input.title, "title");
  const line = cleanText(input.line, "line");
  const url = input.url ? input.url : null;
  if (url) {
    const p = adUrlProblem(url);
    if (p) throw new GameError("bad_url", p);
  }
  const cost = AD_MARKET.perDay * input.days;
  return db.tx(async (q) => {
    const [dup] = await q.query<Row>("SELECT * FROM ad_campaigns WHERE user_id = $1 AND request_id = $2", [userId, input.requestId]);
    if (dup) return { campaign: dto(dup), duplicate: true };
    const [{ n }] = (await q.query<{ n: number }>("SELECT count(*)::int AS n FROM ad_campaigns WHERE user_id = $1 AND (status = 'pending' OR (status = 'approved' AND ends_at > now()))", [userId])) as [{ n: number }];
    if (Number(n) >= MAX_OPEN) throw new GameError("limit", `You can have up to ${MAX_OPEN} campaigns waiting or running at once.`);
    const c = await loadCharacter(q, userId, { lock: true });
    if (!c) throw new GameError("no_character", "Create a character first.", 404);
    const [row] = await q.query<Row>(
      "INSERT INTO ad_campaigns (user_id, request_id, board, title, line, colour, url, days, cost) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *",
      [userId, input.requestId, input.board, title, line, input.colour, url, input.days, cost],
    );
    await post(q, c, -cost, "ads.campaign", `ad:${String(row!.id)}`, { board: input.board, days: input.days });
    await saveCharacter(q, c);
    return { campaign: dto(row!), duplicate: false };
  });
}

export async function myAds(q: Queryable, userId: string) {
  return (await q.query<Row>("SELECT * FROM ad_campaigns WHERE user_id = $1 ORDER BY created_at DESC LIMIT 30", [userId])).map(dto);
}

async function refund(q: Queryable, r: Row) {
  const c = await loadCharacter(q, String(r.user_id), { lock: true });
  if (!c) return;
  await post(q, c, Number(r.cost), "ads.refund", `adrefund:${String(r.id)}`, { board: Number(r.board) });
  await saveCharacter(q, c);
}

export async function cancelAd(db: Db, userId: string, id: string) {
  return db.tx(async (q) => {
    const [r] = await q.query<Row>("SELECT * FROM ad_campaigns WHERE id = $1 AND user_id = $2 FOR UPDATE", [id, userId]);
    if (!r) throw new GameError("not_found", "Campaign not found.", 404);
    if (r.status !== "pending") throw new GameError("not_cancellable", "Only campaigns waiting for review can be cancelled.");
    await q.query("UPDATE ad_campaigns SET status = 'cancelled' WHERE id = $1", [id]);
    await refund(q, r);
    return { ok: true };
  });
}

export async function reviewAd(db: Db, adminId: string, input: z.infer<typeof AdReviewInput>) {
  return db.tx(async (q) => {
    const [r] = await q.query<Row>("SELECT * FROM ad_campaigns WHERE id = $1 FOR UPDATE", [input.id]);
    if (!r) throw new GameError("not_found", "Campaign not found.", 404);
    if (r.status !== "pending") throw new GameError("already_reviewed", "That campaign was already reviewed.", 409);
    if (input.approve) {
      await q.query("UPDATE ad_campaigns SET status = 'approved', starts_at = now(), ends_at = now() + ($2 || ' days')::interval, reviewed_by = $3, reviewed_at = now(), review_note = $4 WHERE id = $1", [input.id, String(r.days), adminId, input.note ?? null]);
    } else {
      await q.query("UPDATE ad_campaigns SET status = 'rejected', reviewed_by = $2, reviewed_at = now(), review_note = $3 WHERE id = $1", [input.id, adminId, input.note ?? "Not approved."]);
      await refund(q, r);
    }
    await q.query("INSERT INTO admin_audit (admin_user_id, action, detail) VALUES ($1, $2, $3)", [adminId, input.approve ? "ad.approve" : "ad.reject", JSON.stringify({ id: input.id })]);
    return { ok: true };
  });
}

export async function pendingAds(q: Queryable) {
  return (await q.query<Row>("SELECT a.*, c.name AS owner FROM ad_campaigns a LEFT JOIN characters c ON c.user_id = a.user_id WHERE a.status = 'pending' ORDER BY a.created_at LIMIT 100", [])).map((r) => ({ ...dto(r), owner: String(r.owner ?? "") }));
}

/** Running campaigns for the city's boards (public fields only; the advertiser is shown by public name). */
export async function liveAds(q: Queryable) {
  const rows = await q.query<Row>("SELECT a.*, c.name AS owner FROM ad_campaigns a LEFT JOIN characters c ON c.user_id = a.user_id WHERE a.status = 'approved' AND a.starts_at <= now() AND a.ends_at > now() ORDER BY a.starts_at LIMIT 200", []);
  return rows.map((r) => ({ id: String(r.id), board: Number(r.board), title: String(r.title), line: String(r.line), colour: String(r.colour), url: (r.url as string | null) ?? null, advertiser: String(r.owner ?? "A resident"), endsAt: new Date(String(r.ends_at)).toISOString() }));
}
