// Public problem and security reports: no account needed. Every field is bounded and validated here; the
// IP address is kept only as a salted hash (for abuse limits); reports are never shown publicly. Security
// reports are flagged and readable only by admins with security access.
import { createHmac, randomBytes } from "node:crypto";
import { z } from "zod";
import { REPORT_CATEGORIES } from "@phlife/shared";
import type { Db, Queryable } from "../db/adapter";
import { GameError } from "../errors";

// eslint-disable-next-line no-control-regex -- stripping control characters is the point
const clean = (s: string) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim();
const Text = (min: number, max: number, label: string) =>
  z
    .string()
    .transform(clean)
    .pipe(z.string().min(min, `${label} is too short.`).max(max, `${label} is too long (${max} characters at most).`));
const Optional = (max: number, label: string) =>
  z
    .string()
    .transform(clean)
    .pipe(z.string().max(max, `${label} is too long (${max} characters at most).`))
    .optional()
    .transform((v) => (v ? v : undefined));

export const PublicReportInput = z
  .object({
    category: z.enum(REPORT_CATEGORIES.map((c) => c.id) as [string, ...string[]]),
    title: Text(4, 120, "Title"),
    description: Text(10, 4000, "Description"),
    steps: Optional(4000, "Steps"),
    username: Optional(40, "Username"),
    email: z
      .string()
      .trim()
      .max(254)
      .optional()
      .transform((v) => (v ? v : undefined))
      .refine((v) => v === undefined || /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(v), "Enter a valid email address, or leave it empty."),
    device: Optional(300, "Device information"),
    /** Honeypot: real people never see or fill this field. */
    website: z.string().max(200).optional(),
    /** Milliseconds the form was open (bots submit instantly). */
    elapsedMs: z.number().int().min(0).max(86_400_000).optional(),
  })
  .strict();

export const ReportReviewInput = z.object({ id: z.string().uuid(), status: z.enum(["triaged", "resolved", "dismissed"]), note: z.string().trim().max(1000).optional() }).strict();

const PER_IP_PER_HOUR = 5;
const GLOBAL_PER_HOUR = 300;

export function ipHash(ip: string, secret: string) {
  return createHmac("sha256", secret).update(`report-ip:${ip}`).digest("hex").slice(0, 32);
}

/** A short, non-sequential reference the reporter can quote (e.g. PHR-7Q2K-M9XD). */
function reference() {
  const A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const b = randomBytes(8);
  const s = [...b].map((x) => A[x % A.length]).join("");
  return `PHR-${s.slice(0, 4)}-${s.slice(4, 8)}`;
}

export async function submitPublicReport(db: Db, input: z.infer<typeof PublicReportInput>, ctx: { ip: string; secret: string; userId?: string }) {
  // Bots: a filled honeypot or an instant submit gets a normal-looking answer but nothing is stored.
  if (input.website || (input.elapsedMs !== undefined && input.elapsedMs < 2500)) return { reference: reference(), stored: false };
  const ih = ipHash(ctx.ip, ctx.secret);
  const since = new Date(Date.now() - 60 * 60_000);
  const [mine] = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM public_reports WHERE ip_hash = $1 AND created_at > $2", [ih, since]);
  if (Number(mine?.n ?? 0) >= PER_IP_PER_HOUR) throw new GameError("rate_limited", "You've sent several reports in the last hour. Please wait a while before sending another, or email support@phlife.app.", 429);
  const [all] = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM public_reports WHERE created_at > $1", [since]);
  if (Number(all?.n ?? 0) >= GLOBAL_PER_HOUR) throw new GameError("busy", "We're receiving a lot of reports right now. Please try again later, or email support@phlife.app.", 503);
  const ref = reference();
  await db.query(
    `INSERT INTO public_reports (reference, category, security, title, description, steps, username, contact_email, device, reporter_id, ip_hash)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
    [ref, input.category, input.category === "security", input.title, input.description, input.steps ?? null, input.username ?? null, input.email ?? null, input.device ?? null, ctx.userId ?? null, ih],
  );
  return { reference: ref, stored: true };
}

/** Admin list. Security reports are included only for admins with security access. */
export async function listPublicReports(q: Queryable, adminId: string, opts: { status?: string; limit?: number } = {}) {
  const [a] = await q.query<{ security_access: boolean }>("SELECT security_access FROM users WHERE id = $1 AND role = 'admin'", [adminId]);
  const canSecurity = Boolean(a?.security_access);
  const rows = await q.query<Record<string, unknown>>(
    `SELECT id, reference, category, security, title, description, steps, username, contact_email, device, status, admin_note, created_at, reviewed_at
     FROM public_reports
     WHERE ($1::boolean OR security = false) AND ($2::text IS NULL OR status = $2)
     ORDER BY created_at DESC LIMIT $3`,
    [canSecurity, opts.status ?? null, Math.min(200, opts.limit ?? 100)],
  );
  const [hidden] = canSecurity ? [{ n: 0 }] : await q.query<{ n: number }>("SELECT count(*)::int AS n FROM public_reports WHERE security = true AND status = 'new'", []);
  return {
    canSecurity,
    hiddenSecurity: Number(hidden?.n ?? 0),
    reports: rows.map((r) => ({
      id: String(r.id),
      reference: String(r.reference),
      category: String(r.category),
      security: Boolean(r.security),
      title: String(r.title),
      description: String(r.description),
      steps: (r.steps as string | null) ?? null,
      username: (r.username as string | null) ?? null,
      contactEmail: (r.contact_email as string | null) ?? null,
      device: (r.device as string | null) ?? null,
      status: String(r.status),
      adminNote: (r.admin_note as string | null) ?? null,
      createdAt: new Date(String(r.created_at)).toISOString(),
    })),
  };
}

export async function reviewPublicReport(db: Db, adminId: string, input: z.infer<typeof ReportReviewInput>) {
  return db.tx(async (q) => {
    const [r] = await q.query<{ security: boolean }>("SELECT security FROM public_reports WHERE id = $1 FOR UPDATE", [input.id]);
    if (!r) throw new GameError("not_found", "Report not found.", 404);
    if (r.security) {
      const [a] = await q.query<{ security_access: boolean }>("SELECT security_access FROM users WHERE id = $1", [adminId]);
      if (!a?.security_access) throw new GameError("forbidden", "Security reports are restricted.", 403);
    }
    await q.query("UPDATE public_reports SET status = $2, admin_note = coalesce($3, admin_note), reviewed_by = $4, reviewed_at = now() WHERE id = $1", [input.id, input.status, input.note ?? null, adminId]);
    await q.query("INSERT INTO admin_audit (admin_user_id, action, detail) VALUES ($1, $2, $3)", [adminId, "report.review", JSON.stringify({ id: input.id, status: input.status })]);
    return { ok: true };
  });
}
