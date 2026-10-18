// Player companies, vacancies, CVs and applications — all in-game. A player registers a company (server fee),
// publishes vacancies at a public venue, others apply with a CV snapshot plus their real in-game record
// (skills, ranks, followers — computed here, never typed in), the owner shortlists/rejects/accepts, and an
// accepted applicant can work paid shifts at the company's venue. Pay comes from the game economy, capped.
import { notify } from "./notifications";
import { VENUES, filterChat, formatNaira, skillLevel, SKILLS, clampNeed, workTitles, type CharacterDTO } from "@phlife/shared";
import { z } from "zod";
import type { Db, Queryable } from "../db/adapter";
import { GameError, isUniqueViolation } from "../errors";
import { addMood, loadCharacter, requireCooldown, setCooldown } from "./character";
import { mutate } from "./game";
import { post } from "./ledger";

export const COMPANY_FEE = 25_000;
export const MAX_COMPANIES = 2;
export const MAX_OPEN_VACANCIES = 5;
export const SHIFT = { energy: 12, fullness: 6, cooldownMin: 30 };
export const CATEGORIES = ["food", "retail", "media", "tech", "logistics", "services", "entertainment", "creative"] as const;

const clean = (s: string, what: string) => {
  const f = filterChat(s);
  if (!f.ok) throw new GameError("bad_text", `Please change the ${what}.`);
  return f.text;
};
const slugify = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
const publicVenues = VENUES.filter((v) => v.id !== "home").map((v) => v.id) as [string, ...string[]];

// ---------------------------------------------------------------- companies

export const CompanyInput = z
  .object({
    name: z.string().trim().min(3).max(40),
    category: z.enum(CATEGORIES),
    description: z.string().trim().min(10).max(400),
    venueId: z.enum(publicVenues),
  })
  .strict();

export async function registerCompany(db: Db, userId: string, input: z.infer<typeof CompanyInput>, now = Date.now()) {
  const name = clean(input.name, "company name");
  const description = clean(input.description, "description");
  const slug = slugify(name);
  if (slug.length < 3) throw new GameError("bad_name", "Use letters or numbers in the name.");
  const { result, character } = await mutate(
    db,
    userId,
    async (q, c) => {
      const [{ n }] = (await q.query<{ n: number }>("SELECT count(*)::int AS n FROM companies WHERE owner_id = $1", [userId])) as [{ n: number }];
      if (Number(n) >= MAX_COMPANIES) throw new GameError("limit", `You can own up to ${MAX_COMPANIES} companies.`);
      let row: Record<string, unknown> | undefined;
      try {
        [row] = await q.query<Record<string, unknown>>(
          "INSERT INTO companies (owner_id, name, slug, category, description, venue_id, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *",
          [userId, name, slug, input.category, description, input.venueId, new Date(now)],
        );
      } catch (err) {
        if (isUniqueViolation(err)) throw new GameError("name_taken", "A company with that name already exists.", 409);
        throw err;
      }
      await post(q, c, -COMPANY_FEE, "company.register", `company:${String(row!.id)}`, { name });
      return companyDTO(row!, c.name);
    },
    now,
  );
  return { character, company: result, message: `${name} is registered. Registration fee: ${formatNaira(COMPANY_FEE)}.` };
}

function companyDTO(r: Record<string, unknown>, ownerName: string) {
  const v = VENUES.find((x) => x.id === r.venue_id);
  return { id: String(r.id), name: String(r.name), slug: String(r.slug), category: String(r.category), description: String(r.description), venueId: String(r.venue_id), venueName: v?.short ?? String(r.venue_id), owner: ownerName };
}

async function ownCompany(q: Queryable, userId: string, companyId: string) {
  const [c] = await q.query<Record<string, unknown>>("SELECT * FROM companies WHERE id = $1", [companyId]);
  if (!c) throw new GameError("not_found", "Company not found.", 404);
  if (c.owner_id !== userId) throw new GameError("forbidden", "Only the owner can do that.", 403);
  return c;
}

// ---------------------------------------------------------------- vacancies

export const VacancyInput = z
  .object({
    companyId: z.string().uuid(),
    title: z.string().trim().min(3).max(60),
    description: z.string().trim().min(10).max(600),
    requirements: z.string().trim().min(3).max(300),
    employment: z.enum(["full_time", "part_time", "gig"]),
    pay: z.number().int().min(0).max(20_000),
    days: z.number().int().min(1).max(30),
  })
  .strict();

export async function publishVacancy(db: Db, userId: string, input: z.infer<typeof VacancyInput>, now = Date.now()) {
  return db.tx(async (q) => {
    await ownCompany(q, userId, input.companyId);
    const [{ n }] = (await q.query<{ n: number }>("SELECT count(*)::int AS n FROM vacancies WHERE company_id = $1 AND status = 'open' AND deadline > $2", [input.companyId, new Date(now)])) as [{ n: number }];
    if (Number(n) >= MAX_OPEN_VACANCIES) throw new GameError("limit", `At most ${MAX_OPEN_VACANCIES} open vacancies per company.`);
    const [row] = await q.query<Record<string, unknown>>(
      "INSERT INTO vacancies (company_id, title, description, requirements, employment, pay, status, deadline, created_at) VALUES ($1,$2,$3,$4,$5,$6,'open',$7,$8) RETURNING *",
      [input.companyId, clean(input.title, "title"), clean(input.description, "description"), clean(input.requirements, "requirements"), input.employment, input.pay, new Date(now + input.days * 86_400_000), new Date(now)],
    );
    return { vacancy: vacancyDTO(row!, null), message: "Vacancy published." };
  });
}

export async function closeVacancy(db: Db, userId: string, vacancyId: string) {
  return db.tx(async (q) => {
    const [v] = await q.query<Record<string, unknown>>("SELECT * FROM vacancies WHERE id = $1", [vacancyId]);
    if (!v) throw new GameError("not_found", "Vacancy not found.", 404);
    await ownCompany(q, userId, String(v.company_id));
    await q.query("UPDATE vacancies SET status = 'closed' WHERE id = $1", [vacancyId]);
    return { message: "Vacancy closed." };
  });
}

function vacancyDTO(r: Record<string, unknown>, company: { name: string; venueId: string } | null) {
  const venue = VENUES.find((x) => x.id === (company?.venueId ?? r.venue_id));
  return {
    id: String(r.id),
    companyId: String(r.company_id),
    company: company?.name ?? (r.company_name == null ? undefined : String(r.company_name)),
    venueId: company?.venueId ?? (r.venue_id == null ? undefined : String(r.venue_id)),
    venueName: venue?.short,
    title: String(r.title),
    description: String(r.description),
    requirements: String(r.requirements),
    employment: String(r.employment),
    pay: Number(r.pay),
    status: String(r.status),
    deadline: new Date(String(r.deadline)).toISOString(),
  };
}

/** Open vacancies across the city (public listing). */
export async function listVacancies(db: Db, now = Date.now()) {
  const rows = await db.query<Record<string, unknown>>(
    `SELECT v.*, c.name AS company_name, c.venue_id FROM vacancies v JOIN companies c ON c.id = v.company_id
     WHERE v.status = 'open' AND v.deadline > $1 ORDER BY v.created_at DESC LIMIT 50`,
    [new Date(now)],
  );
  return rows.map((r) => vacancyDTO(r, null));
}

// ---------------------------------------------------------------- CVs

const Entry = z.object({ title: z.string().trim().min(2).max(60), place: z.string().trim().max(60), years: z.string().trim().max(20) }).strict();
export const CvInput = z
  .object({
    headline: z.string().trim().min(3).max(80),
    about: z.string().trim().max(500),
    education: z.array(Entry).max(6),
    experience: z.array(Entry).max(8),
    goals: z.string().trim().max(300),
  })
  .strict();

export async function saveCv(db: Db, userId: string, input: z.infer<typeof CvInput>) {
  const t = (s: string) => (s ? clean(s, "CV text") : s);
  const cv = {
    headline: t(input.headline),
    about: t(input.about),
    education: input.education.map((e) => ({ title: t(e.title), place: t(e.place), years: t(e.years) })),
    experience: input.experience.map((e) => ({ title: t(e.title), place: t(e.place), years: t(e.years) })),
    goals: t(input.goals),
  };
  await db.query(
    `INSERT INTO cvs (user_id, headline, about, education, experience, goals, updated_at) VALUES ($1,$2,$3,$4,$5,$6,now())
     ON CONFLICT (user_id) DO UPDATE SET headline = EXCLUDED.headline, about = EXCLUDED.about, education = EXCLUDED.education,
       experience = EXCLUDED.experience, goals = EXCLUDED.goals, updated_at = now()`,
    [userId, cv.headline, cv.about, JSON.stringify(cv.education), JSON.stringify(cv.experience), cv.goals],
  );
  return { cv: await getCv(db, userId), message: "CV saved." };
}

export async function getCv(db: Queryable, userId: string) {
  const [r] = await db.query<Record<string, unknown>>("SELECT * FROM cvs WHERE user_id = $1", [userId]);
  const earned = await earnedRecord(db, userId);
  if (!r) return { cv: null, earned };
  return { cv: { headline: String(r.headline), about: String(r.about), education: r.education, experience: r.experience, goals: String(r.goals) }, earned };
}

/** What the player has actually achieved in game — computed, so it can't be typed in or inflated. */
async function earnedRecord(q: Queryable, userId: string) {
  const c = await loadCharacter(q, userId, { lock: false });
  if (!c) return null;
  return {
    name: c.name,
    lifePath: c.lifePath,
    // Only work actually done: a CV must never list a job the player hasn't had.
    work: workTitles({ employee: c.xpEmployee, freelance: c.xpFreelance, business: c.xpBusiness }).map((t) => t.title),
    skills: Object.fromEntries(SKILLS.map((s) => [s.name, skillLevel(c.skills[s.id] ?? 0)])),
    followers: c.followers,
  };
}

// ---------------------------------------------------------------- applications

export const ApplyInput = z.object({ vacancyId: z.string().uuid(), cover: z.string().trim().min(10).max(600) }).strict();

export async function apply(db: Db, userId: string, input: z.infer<typeof ApplyInput>, now = Date.now()) {
  return db.tx(async (q) => {
    const [v] = await q.query<Record<string, unknown>>("SELECT v.*, c.owner_id FROM vacancies v JOIN companies c ON c.id = v.company_id WHERE v.id = $1", [input.vacancyId]);
    if (!v) throw new GameError("not_found", "Vacancy not found.", 404);
    if (v.status !== "open" || new Date(String(v.deadline)).getTime() < now) throw new GameError("closed", "This vacancy is closed.", 409);
    if (v.owner_id === userId) throw new GameError("own_company", "You can't apply to your own company.");
    const { cv, earned } = await getCv(q, userId);
    if (!cv) throw new GameError("no_cv", "Write your CV first (Phone → CV).", 409);
    try {
      await q.query(
        "INSERT INTO applications (vacancy_id, applicant_id, cover, cv, status, created_at, updated_at) VALUES ($1,$2,$3,$4,'submitted',$5,$5)",
        [input.vacancyId, userId, clean(input.cover, "cover note"), JSON.stringify({ ...cv, earned }), new Date(now)],
      );
    } catch (err) {
      if (isUniqueViolation(err)) throw new GameError("already_applied", "You've already applied for this job.", 409);
      throw err;
    }
    return { message: "Application sent. The company will review it." };
  });
}

export async function withdraw(db: Db, userId: string, applicationId: string) {
  const rows = await db.query(
    "UPDATE applications SET status = 'withdrawn', updated_at = now() WHERE id = $1 AND applicant_id = $2 AND status IN ('submitted', 'shortlisted') RETURNING id",
    [applicationId, userId],
  );
  if (!rows.length) throw new GameError("not_withdrawable", "That application can't be withdrawn.", 409);
  return { message: "Application withdrawn." };
}

export async function myApplications(db: Db, userId: string) {
  const rows = await db.query<Record<string, unknown>>(
    `SELECT a.id, a.status, a.created_at, v.id AS vacancy_id, v.title, v.pay, c.name AS company, c.venue_id
     FROM applications a JOIN vacancies v ON v.id = a.vacancy_id JOIN companies c ON c.id = v.company_id
     WHERE a.applicant_id = $1 ORDER BY a.created_at DESC`,
    [userId],
  );
  const jobs = await db.query<{ vacancy_id: string }>("SELECT vacancy_id FROM employments WHERE user_id = $1", [userId]);
  const employed = new Set(jobs.map((j) => j.vacancy_id));
  return rows.map((r) => ({
    id: String(r.id),
    status: String(r.status),
    vacancyId: String(r.vacancy_id),
    title: String(r.title),
    pay: Number(r.pay),
    company: String(r.company),
    venueId: String(r.venue_id),
    venueName: VENUES.find((v) => v.id === r.venue_id)?.short,
    employed: employed.has(String(r.vacancy_id)),
    createdAt: new Date(String(r.created_at)).toISOString(),
  }));
}

/** The owner's view: their companies, vacancies and applications (applicant's public name + shared CV only). */
export async function myCompanies(db: Db, userId: string) {
  const companies = await db.query<Record<string, unknown>>("SELECT * FROM companies WHERE owner_id = $1 ORDER BY created_at", [userId]);
  const out = [];
  for (const c of companies) {
    const vacancies = await db.query<Record<string, unknown>>("SELECT * FROM vacancies WHERE company_id = $1 ORDER BY created_at DESC", [c.id]);
    const vs = [];
    for (const v of vacancies) {
      const apps = await db.query<Record<string, unknown>>(
        `SELECT a.id, a.status, a.cover, a.cv, a.created_at, ch.name FROM applications a JOIN characters ch ON ch.user_id = a.applicant_id
         WHERE a.vacancy_id = $1 AND a.status <> 'withdrawn' ORDER BY a.created_at`,
        [v.id],
      );
      vs.push({ ...vacancyDTO(v, { name: String(c.name), venueId: String(c.venue_id) }), applications: apps.map((a) => ({ id: String(a.id), applicant: String(a.name), status: String(a.status), cover: String(a.cover), cv: a.cv, createdAt: new Date(String(a.created_at)).toISOString() })) });
    }
    out.push({ ...companyDTO(c, ""), vacancies: vs });
  }
  return out;
}

export const DecideInput = z.object({ applicationId: z.string().uuid(), status: z.enum(["shortlisted", "rejected", "accepted"]) }).strict();

export async function decide(db: Db, userId: string, input: z.infer<typeof DecideInput>) {
  return db.tx(async (q) => {
    const [a] = await q.query<Record<string, unknown>>(
      "SELECT a.*, v.company_id, v.status AS vstatus FROM applications a JOIN vacancies v ON v.id = a.vacancy_id WHERE a.id = $1 FOR UPDATE",
      [input.applicationId],
    );
    if (!a) throw new GameError("not_found", "Application not found.", 404);
    await ownCompany(q, userId, String(a.company_id));
    if (a.status === "withdrawn" || a.status === "accepted" || a.status === "rejected") throw new GameError("final", `This application is already ${String(a.status)}.`, 409);
    await q.query("UPDATE applications SET status = $2, updated_at = now() WHERE id = $1", [a.id, input.status]);
    if (input.status === "accepted") {
      await q.query("INSERT INTO employments (user_id, vacancy_id) VALUES ($1, $2) ON CONFLICT DO NOTHING", [a.applicant_id, a.vacancy_id]);
    }
    const [v] = await q.query<{ title: string; company: string }>("SELECT v.title, c.name AS company FROM vacancies v JOIN companies c ON c.id = v.company_id WHERE v.id = $1", [a.vacancy_id]);
    const said = input.status === "accepted" ? "You're hired" : input.status === "shortlisted" ? "You've been shortlisted" : "Your application wasn't successful";
    await notify(q, String(a.applicant_id), { category: "jobs", kind: `application.${input.status}`, title: `${said}: ${v?.title ?? "a job"}`, body: v?.company ?? "", link: { app: "jobs" }, key: `app:${String(a.id)}:${input.status}` });
    return { message: input.status === "accepted" ? "Hired! They can now work shifts at your company." : `Marked ${input.status}.` };
  });
}

// ---------------------------------------------------------------- working for a player company

export const CompanyShiftInput = z.object({ vacancyId: z.string().uuid() }).strict();

/** A shift for the company you were hired by, at its venue. Pay = the vacancy's pay (≤ ₦20,000), paid by the
 *  game economy; mood −3, energy and fullness costs, 30-minute cooldown. */
export async function companyShift(db: Db, world: { atVenue(userId: string, venueId: string): boolean }, userId: string, input: z.infer<typeof CompanyShiftInput>, now = Date.now()): Promise<{ character: CharacterDTO; message: string }> {
  const [job] = await db.query<Record<string, unknown>>(
    "SELECT v.title, v.pay, v.status, c.name AS company, c.venue_id FROM employments e JOIN vacancies v ON v.id = e.vacancy_id JOIN companies c ON c.id = v.company_id WHERE e.user_id = $1 AND e.vacancy_id = $2",
    [userId, input.vacancyId],
  );
  if (!job) throw new GameError("not_hired", "You haven't been hired for that job.", 403);
  if (!world.atVenue(userId, String(job.venue_id))) throw new GameError("not_here", `Go to ${VENUES.find((v) => v.id === job.venue_id)?.short ?? "the workplace"} to work.`, 409);
  const { result, character } = await mutate(
    db,
    userId,
    async (q, c) => {
      requireCooldown(c, `job:${input.vacancyId}`, now, "Your next shift");
      if (c.energy < SHIFT.energy) throw new GameError("tired", `You need ${SHIFT.energy} energy for a shift.`);
      if (c.fullness < SHIFT.fullness) throw new GameError("hungry", "You're too hungry to work. Eat first.");
      c.energy = clampNeed(c.energy - SHIFT.energy);
      c.fullness = clampNeed(c.fullness - SHIFT.fullness);
      addMood(c, -3);
      const pay = Number(job.pay);
      if (pay > 0) {
        const ledgerId = await post(q, c, pay, "company.pay", null, { vacancy: input.vacancyId });
        await notify(q, c.userId, { category: "jobs", kind: "shift.paid", title: `Shift paid: +${formatNaira(pay)}`, body: `${String(job.title)} at ${String(job.company)}.`, link: { app: "bank" }, amount: pay, key: `ledger:${ledgerId}` });
      }
      c.xpEmployee += 8;
      c.stats.shifts += 1;
      setCooldown(c, `job:${input.vacancyId}`, now + SHIFT.cooldownMin * 60_000);
      return `Shift done as ${String(job.title)} at ${String(job.company)}: +${formatNaira(pay)}.`;
    },
    now,
  );
  return { character, message: result };
}
