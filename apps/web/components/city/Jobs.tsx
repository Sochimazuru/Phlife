"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Briefcase, Building2, FileText, Plus, Trash2 } from "lucide-react";
import { LIFE_PATHS, STARTER_WORK, VENUES, formatNaira, type VenueKind } from "@phlife/shared";
import { Panel } from "@/components/Panel";
import { VenueIcon } from "@/components/icons";
import { api, type Cv, type CvEntry, type Earned, type MyApplication, type OwnedCompany, type Vacancy } from "@/lib/api";
import { useGame } from "@/lib/store";
import { TasksTab } from "./Tasks";

type Nav = { onWalk: (v: VenueKind) => void; onRide: (v: VenueKind) => void; onClose: () => void };
type Tab = "find" | "tasks" | "mine" | "company";

const CATEGORIES = ["food", "retail", "media", "tech", "logistics", "services", "entertainment", "creative"] as const;
const EMPLOYMENT: Record<string, string> = { full_time: "Full-time", part_time: "Part-time", gig: "Gig" };
const STATUS: Record<string, string> = { submitted: "Submitted", shortlisted: "Shortlisted", rejected: "Not selected", accepted: "Hired", withdrawn: "Withdrawn" };
/** Built-in city work (venue services), listed beside player companies' vacancies. */
const CITY_WORK: { venue: VenueKind; title: string; detail: string }[] = [
  { venue: "yard", title: "Shift at the Logistics Yard", detail: "steady pay, promotions" },
  { venue: "hub", title: "Freelance gigs", detail: "needs a data bundle" },
  { venue: "buka", title: "Run your bole stand", detail: "buy stock at Creek Market first" },
  { venue: "mechanic", title: "Apprentice mechanic shift", detail: "paid per shift" },
  { venue: "radio", title: "Host a radio segment", detail: "pay + followers" },
  { venue: "university", title: "Tutor first-years", detail: "needs Study level 2" },
];
const publicVenues = VENUES.filter((v) => v.id !== "home");

function VenueRow({ venue, title, detail, suggested, onWalk, onRide, children }: { venue: string; title: string; detail: string; suggested?: boolean; onWalk: (v: VenueKind) => void; onRide: (v: VenueKind) => void; children?: React.ReactNode }) {
  const v = VENUES.find((x) => x.id === venue);
  return (
    <li className="row" style={{ flexWrap: "wrap" }} data-suggested={suggested || undefined}>
      <div className="row-lead">
        <span className="row-ic" style={{ background: v?.color ?? "#64748b" }} aria-hidden="true">
          {v ? <VenueIcon id={v.id} size={18} /> : <Briefcase size={18} />}
        </span>
        <div className="row-main">
          <b>{title}</b>
          <small>{detail}</small>
        </div>
      </div>
      <div style={{ display: "flex", gap: 6 }}>
        {children}
        {v && (
          <>
            <button className="btn small secondary" onClick={() => onWalk(v.id)}>
              Walk
            </button>
            <button className="btn small secondary" onClick={() => onRide(v.id)}>
              Ride
            </button>
          </>
        )}
      </div>
    </li>
  );
}

/** Jobs: vacancies from residents' companies (apply with your CV), your applications and shifts, your companies. */
export function JobsHub({ onWalk, onRide, onClose }: Nav) {
  const { character: me, setCharacter, toast, run, busy } = useGame();
  // Work that fits the player's life path comes first, marked as a suggestion; every job stays open to everyone.
  const suggested = me.lifePath ? STARTER_WORK[me.lifePath] : [];
  const pathName = LIFE_PATHS.find((p) => p.id === me.lifePath)?.name;
  const cityWork = [...CITY_WORK].sort((a, b) => Number(suggested.some((s) => s.venue === b.venue)) - Number(suggested.some((s) => s.venue === a.venue)));
  const [tab, setTab] = useState<Tab>("find");
  const [vacancies, setVacancies] = useState<Vacancy[]>([]);
  const [apps, setApps] = useState<MyApplication[]>([]);
  const [companies, setCompanies] = useState<OwnedCompany[]>([]);
  const [fee, setFee] = useState(0);
  const [applying, setApplying] = useState<Vacancy | null>(null);
  const [cover, setCover] = useState("");

  const load = useCallback(async () => {
    const [v, a, c] = await Promise.all([api.vacancies().catch(() => null), api.myApplications().catch(() => null), api.myCompanies().catch(() => null)]);
    if (v) setVacancies(v.vacancies);
    if (a) setApps(a.applications);
    if (c) {
      setCompanies(c.companies);
      setFee(c.fee);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const submitApplication = async (e: FormEvent) => {
    e.preventDefault();
    if (!applying) return;
    const r = await run("apply", () => api.apply(applying.id, cover.trim()));
    if (!r) return;
    toast("success", r.message);
    setApplying(null);
    setCover("");
    void load();
  };
  const withdraw = async (id: string) => {
    const r = await run("withdraw", () => api.withdraw(id));
    if (r) toast("info", r.message);
    void load();
  };
  const shift = async (vacancyId: string) => {
    const r = await run("cshift", () => api.companyShift(vacancyId));
    if (!r) return;
    setCharacter(r.character);
    toast("success", r.message ?? "Shift done.");
  };
  const ownIds = new Set(companies.map((c) => c.id));

  return (
    <Panel title="Jobs" subtitle="Work in the city, paid tasks from players, your companies" icon={<Briefcase size={20} />} tone="#7c3aed" onClose={onClose}>
      <div className="tabs" role="tablist" style={{ gridTemplateColumns: "repeat(4, minmax(0, 1fr))" }}>
        {(
          [
            ["find", "Work"],
            ["tasks", "Tasks"],
            ["mine", `Applied${apps.length ? ` (${apps.length})` : ""}`],
            ["company", "Company"],
          ] as const
        ).map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>

      {tab === "find" && applying && (
        <form onSubmit={submitApplication} aria-label="Apply">
          <h3 className="section-title">Apply: {applying.title}</h3>
          <p className="hint">
            {applying.company} · {applying.venueName} · {formatNaira(applying.pay)} a shift. Your saved CV and your in-game record are attached.
          </p>
          <div className="field">
            <label htmlFor="cover">Why you? (10–600 characters)</label>
            <textarea id="cover" rows={4} value={cover} onChange={(e) => setCover(e.target.value)} minLength={10} maxLength={600} required />
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" className="btn secondary" onClick={() => setApplying(null)}>
              Cancel
            </button>
            <button className="btn block" disabled={busy === "apply"}>
              Send application
            </button>
          </div>
        </form>
      )}
      {tab === "find" && !applying && (
        <>
          <h3 className="section-title">Company vacancies</h3>
          <ul className="list">
            {vacancies.length === 0 && <li className="hint">No open vacancies right now. Residents post them from their companies.</li>}
            {vacancies.map((v) => (
              <li key={v.id} className="row" style={{ flexWrap: "wrap" }}>
                <div className="row-main">
                  <b>{v.title}</b>
                  <small>
                    {v.company} · {v.venueName} · {EMPLOYMENT[v.employment] ?? v.employment} · {formatNaira(v.pay)}/shift · closes {new Date(v.deadline).toLocaleDateString()}
                  </small>
                  <small>{v.description}</small>
                  <small>Needs: {v.requirements}</small>
                </div>
                {ownIds.has(v.companyId) ? (
                  <span className="hint">Your company</span>
                ) : apps.some((a) => a.vacancyId === v.id && a.status !== "withdrawn") ? (
                  <span className="hint">Applied</span>
                ) : (
                  <button className="btn small" onClick={() => setApplying(v)}>
                    Apply
                  </button>
                )}
              </li>
            ))}
          </ul>
          <h3 className="section-title">City work</h3>
          <ul className="list">
            {cityWork.map((w) => {
              const s = suggested.find((x) => x.venue === w.venue);
              return <VenueRow key={w.venue} {...w} detail={s ? `Suggested for your ${pathName} path: ${s.why}` : w.detail} suggested={!!s} onWalk={onWalk} onRide={onRide} />;
            })}
          </ul>
        </>
      )}

      {tab === "mine" && (
        <ul className="list">
          {apps.length === 0 && <li className="hint">You haven't applied for anything yet.</li>}
          {apps.map((a) => (
            <VenueRow key={a.id} venue={a.venueId} title={`${a.title} — ${a.company}`} detail={`${STATUS[a.status] ?? a.status} · ${formatNaira(a.pay)}/shift · ${a.venueName ?? ""}`} onWalk={onWalk} onRide={onRide}>
              {a.employed && (
                <button className="btn small" disabled={busy === "cshift"} onClick={() => shift(a.vacancyId)}>
                  Work shift
                </button>
              )}
              {(a.status === "submitted" || a.status === "shortlisted") && (
                <button className="btn small secondary" disabled={busy === "withdraw"} onClick={() => withdraw(a.id)}>
                  Withdraw
                </button>
              )}
            </VenueRow>
          ))}
        </ul>
      )}

      {tab === "tasks" && <TasksTab />}
      {tab === "company" && <Companies companies={companies} fee={fee} reload={load} />}
    </Panel>
  );
}

function Companies({ companies, fee, reload }: { companies: OwnedCompany[]; fee: number; reload: () => Promise<void> }) {
  const { character: c, setCharacter, toast, run, busy } = useGame();
  const [form, setForm] = useState({ name: "", category: "food" as string, description: "", venueId: "buka" as string });
  const [vac, setVac] = useState<{ companyId: string; title: string; description: string; requirements: string; employment: string; pay: string; days: string } | null>(null);

  const register = async (e: FormEvent) => {
    e.preventDefault();
    const r = await run("company", () => api.registerCompany(form));
    if (!r) return;
    setCharacter(r.character);
    toast("success", r.message ?? "Company registered.");
    setForm({ ...form, name: "", description: "" });
    void reload();
  };
  const publish = async (e: FormEvent) => {
    e.preventDefault();
    if (!vac) return;
    const r = await run("vacancy", () => api.publishVacancy({ ...vac, pay: Math.round(Number(vac.pay)), days: Math.round(Number(vac.days)) }));
    if (!r) return;
    toast("success", r.message);
    setVac(null);
    void reload();
  };
  const decide = async (id: string, status: "shortlisted" | "rejected" | "accepted") => {
    const r = await run("decide", () => api.decide(id, status));
    if (r) toast("success", r.message);
    void reload();
  };
  const close = async (id: string) => {
    const r = await run("closevac", () => api.closeVacancy(id));
    if (r) toast("info", r.message);
    void reload();
  };

  return (
    <>
      {companies.map((co) => (
        <section key={co.id} className="card" style={{ marginBottom: 12 }}>
          <h3 className="section-title" style={{ display: "flex", gap: 6, alignItems: "center" }}>
            <Building2 size={16} aria-hidden="true" /> {co.name}
          </h3>
          <p className="hint">
            {co.category} · based at {co.venueName}. {co.description}
          </p>
          {co.vacancies.map((v) => (
            <div key={v.id} style={{ borderTop: "1px solid var(--line)", paddingTop: 8, marginTop: 8 }}>
              <b>{v.title}</b>{" "}
              <small className="hint">
                {v.status === "open" ? "open" : v.status} · {formatNaira(v.pay)}/shift · {v.applications.length} applicant{v.applications.length === 1 ? "" : "s"}
              </small>
              {v.status === "open" && (
                <button className="btn small secondary" style={{ marginLeft: 8 }} disabled={busy === "closevac"} onClick={() => close(v.id)}>
                  Close
                </button>
              )}
              <ul className="list">
                {v.applications.map((a) => (
                  <li key={a.id} className="row" style={{ flexWrap: "wrap" }}>
                    <div className="row-main">
                      <b>
                        {a.applicant} · {STATUS[a.status] ?? a.status}
                      </b>
                      {a.cv && <small>{a.cv.headline}</small>}
                      {a.cv?.earned && (
                        <small>
                          Record: {Object.entries(a.cv.earned.skills)
                            .filter(([, n]) => n > 0)
                            .map(([k, n]) => `${k} ${n}`)
                            .join(", ") || "new in town"}
                          {a.cv.earned.followers ? ` · ${a.cv.earned.followers} followers` : ""}
                        </small>
                      )}
                      <small>“{a.cover}”</small>
                    </div>
                    {(a.status === "submitted" || a.status === "shortlisted") && (
                      <div style={{ display: "flex", gap: 6 }}>
                        {a.status === "submitted" && (
                          <button className="btn small secondary" disabled={busy === "decide"} onClick={() => decide(a.id, "shortlisted")}>
                            Shortlist
                          </button>
                        )}
                        <button className="btn small secondary" disabled={busy === "decide"} onClick={() => decide(a.id, "rejected")}>
                          Reject
                        </button>
                        <button className="btn small" disabled={busy === "decide"} onClick={() => decide(a.id, "accepted")}>
                          Hire
                        </button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {vac?.companyId === co.id ? (
            <form onSubmit={publish} aria-label="New vacancy" style={{ marginTop: 10 }}>
              <div className="field">
                <label htmlFor="v-title">Job title</label>
                <input id="v-title" value={vac.title} onChange={(e) => setVac({ ...vac, title: e.target.value })} minLength={3} maxLength={60} required />
              </div>
              <div className="field">
                <label htmlFor="v-desc">Description</label>
                <textarea id="v-desc" rows={3} value={vac.description} onChange={(e) => setVac({ ...vac, description: e.target.value })} minLength={10} maxLength={600} required />
              </div>
              <div className="field">
                <label htmlFor="v-req">Requirements</label>
                <input id="v-req" value={vac.requirements} onChange={(e) => setVac({ ...vac, requirements: e.target.value })} minLength={3} maxLength={300} required />
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
                <div className="field">
                  <label htmlFor="v-type">Type</label>
                  <select id="v-type" value={vac.employment} onChange={(e) => setVac({ ...vac, employment: e.target.value })}>
                    {Object.entries(EMPLOYMENT).map(([k, l]) => (
                      <option key={k} value={k}>
                        {l}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="v-pay">Pay/shift ₦</label>
                  <input id="v-pay" inputMode="numeric" value={vac.pay} onChange={(e) => setVac({ ...vac, pay: e.target.value.replace(/[^0-9]/g, "") })} required />
                </div>
                <div className="field">
                  <label htmlFor="v-days">Open (days)</label>
                  <input id="v-days" inputMode="numeric" value={vac.days} onChange={(e) => setVac({ ...vac, days: e.target.value.replace(/[^0-9]/g, "") })} required />
                </div>
              </div>
              <p className="hint">Pay up to ₦20,000 a shift, paid by the city economy to hired staff. Up to 5 open vacancies.</p>
              <div style={{ display: "flex", gap: 8 }}>
                <button type="button" className="btn secondary" onClick={() => setVac(null)}>
                  Cancel
                </button>
                <button className="btn block" disabled={busy === "vacancy"}>
                  Publish vacancy
                </button>
              </div>
            </form>
          ) : (
            <button className="btn small" style={{ marginTop: 10 }} onClick={() => setVac({ companyId: co.id, title: "", description: "", requirements: "", employment: "part_time", pay: "3000", days: "7" })}>
              <Plus size={14} aria-hidden="true" /> Post a vacancy
            </button>
          )}
        </section>
      ))}
      {companies.length < 2 && (
        <form onSubmit={register} aria-label="Register a company">
          <h3 className="section-title">Register a company</h3>
          <p className="hint">
            Registration fee {formatNaira(fee)} (game money; you have {formatNaira(c.cash)}). Names are unique. Your company is fictional and based at a public venue.
          </p>
          <div className="field">
            <label htmlFor="co-name">Company name</label>
            <input id="co-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} minLength={3} maxLength={40} required />
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            <div className="field">
              <label htmlFor="co-cat">Category</label>
              <select id="co-cat" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                {CATEGORIES.map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="co-venue">Based at</label>
              <select id="co-venue" value={form.venueId} onChange={(e) => setForm({ ...form, venueId: e.target.value })}>
                {publicVenues.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.short}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="field">
            <label htmlFor="co-desc">What you do</label>
            <textarea id="co-desc" rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} minLength={10} maxLength={400} required />
          </div>
          <button className="btn block" disabled={busy === "company" || c.cash < fee}>
            Register for {formatNaira(fee)}
          </button>
        </form>
      )}
    </>
  );
}

const blankEntry = (): CvEntry => ({ title: "", place: "", years: "" });

/** CV editor. Employers see what you write plus your real in-game record (computed by the server, not editable). */
export function CvPanel({ onClose }: { onClose: () => void }) {
  const { toast, run, busy } = useGame();
  const [cv, setCv] = useState<Cv>({ headline: "", about: "", education: [], experience: [], goals: "" });
  const [earned, setEarned] = useState<Earned | null>(null);
  useEffect(() => {
    api
      .cv()
      .then((r) => {
        if (r.cv) setCv(r.cv);
        setEarned(r.earned);
      })
      .catch(() => undefined);
  }, []);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    const clean = (l: CvEntry[]) => l.filter((x) => x.title.trim().length >= 2);
    const r = await run("cv", () => api.saveCv({ ...cv, education: clean(cv.education), experience: clean(cv.experience) }));
    if (!r) return;
    toast("success", r.message);
    if (r.cv.cv) setCv(r.cv.cv);
    setEarned(r.cv.earned);
  };

  const list = (key: "education" | "experience", label: string, max: number) => (
    <fieldset className="field" style={{ border: 0, padding: 0 }}>
      <legend className="section-title">{label}</legend>
      {cv[key].map((en, i) => (
        <div key={i} style={{ display: "grid", gridTemplateColumns: "2fr 2fr 1fr auto", gap: 6, marginBottom: 6 }}>
          <input aria-label={`${label} ${i + 1} title`} placeholder="Title" value={en.title} maxLength={60} onChange={(e) => setCv({ ...cv, [key]: cv[key].map((x, j) => (j === i ? { ...x, title: e.target.value } : x)) })} />
          <input aria-label={`${label} ${i + 1} place`} placeholder="Where" value={en.place} maxLength={60} onChange={(e) => setCv({ ...cv, [key]: cv[key].map((x, j) => (j === i ? { ...x, place: e.target.value } : x)) })} />
          <input aria-label={`${label} ${i + 1} years`} placeholder="Years" value={en.years} maxLength={20} onChange={(e) => setCv({ ...cv, [key]: cv[key].map((x, j) => (j === i ? { ...x, years: e.target.value } : x)) })} />
          <button type="button" className="icon-btn" aria-label={`Remove ${label} ${i + 1}`} onClick={() => setCv({ ...cv, [key]: cv[key].filter((_, j) => j !== i) })}>
            <Trash2 size={16} />
          </button>
        </div>
      ))}
      {cv[key].length < max && (
        <button type="button" className="btn small secondary" onClick={() => setCv({ ...cv, [key]: [...cv[key], blankEntry()] })}>
          <Plus size={14} aria-hidden="true" /> Add
        </button>
      )}
    </fieldset>
  );

  return (
    <Panel title="CV" subtitle="What employers see when you apply" icon={<FileText size={20} />} tone="#0369a1" onClose={onClose}>
      {earned && (
        <section className="card" style={{ marginBottom: 12 }} aria-label="Your in-game record">
          <h3 className="section-title">Your record (verified by PHLife)</h3>
          <dl className="kv">
            <dt>Name</dt>
            <dd>{earned.name}</dd>
            {earned.lifePath && (
              <>
                <dt>Life path (aim)</dt>
                <dd>{LIFE_PATHS.find((p) => p.id === earned.lifePath)?.name ?? earned.lifePath}</dd>
              </>
            )}
            <dt>Work</dt>
            <dd>{earned.work.length ? earned.work.join("; ") : "No work yet"}</dd>
            <dt>Skills</dt>
            <dd>
              {Object.entries(earned.skills)
                .filter(([, n]) => n > 0)
                .map(([k, n]) => `${k} ${n}`)
                .join(", ") || "—"}
            </dd>
            <dt>Followers</dt>
            <dd>{earned.followers}</dd>
          </dl>
        </section>
      )}
      <form onSubmit={save}>
        <div className="field">
          <label htmlFor="cv-head">Headline</label>
          <input id="cv-head" value={cv.headline} onChange={(e) => setCv({ ...cv, headline: e.target.value })} minLength={3} maxLength={80} required placeholder="e.g. Reliable rider and aspiring chef" />
        </div>
        <div className="field">
          <label htmlFor="cv-about">About you</label>
          <textarea id="cv-about" rows={3} value={cv.about} onChange={(e) => setCv({ ...cv, about: e.target.value })} maxLength={500} />
        </div>
        {list("education", "Education", 6)}
        {list("experience", "Experience", 8)}
        <div className="field">
          <label htmlFor="cv-goals">Goals</label>
          <textarea id="cv-goals" rows={2} value={cv.goals} onChange={(e) => setCv({ ...cv, goals: e.target.value })} maxLength={300} />
        </div>
        <button className="btn block" disabled={busy === "cv"}>
          Save CV
        </button>
        <p className="hint">Everything here is fictional, in-game information. Don't include real phone numbers or addresses.</p>
      </form>
    </Panel>
  );
}
