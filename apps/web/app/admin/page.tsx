"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Activity, BarChart3, Briefcase, CreditCard, Flag, Gauge, HeartPulse, LayoutDashboard, LogOut, Megaphone, RefreshCw, ScrollText, ShieldAlert, ShieldCheck } from "lucide-react";
import { api } from "@/lib/api";

// PHLife admin console — read-only analytics. Every request is authorised on the server (role = admin);
// this page only renders what the API returns and shows nothing to other accounts.

type Section = "overview" | "features" | "economy" | "billing" | "activity" | "business" | "health" | "reports" | "ads" | "audit";
const SECTIONS: { id: Section; label: string; icon: React.ReactNode }[] = [
  { id: "overview", label: "Overview", icon: <LayoutDashboard size={17} /> },
  { id: "features", label: "Features", icon: <BarChart3 size={17} /> },
  { id: "economy", label: "Economy", icon: <Gauge size={17} /> },
  { id: "billing", label: "Top-ups", icon: <CreditCard size={17} /> },
  { id: "activity", label: "Activity", icon: <Activity size={17} /> },
  { id: "business", label: "Businesses", icon: <Briefcase size={17} /> },
  { id: "health", label: "Health", icon: <HeartPulse size={17} /> },
  { id: "reports", label: "Reports", icon: <Flag size={17} /> },
  { id: "ads", label: "Ad review", icon: <Megaphone size={17} /> },
  { id: "audit", label: "Audit log", icon: <ScrollText size={17} /> },
];
const PRESETS = [
  { id: "1", label: "24 h", days: 1 },
  { id: "7", label: "7 days", days: 7 },
  { id: "30", label: "30 days", days: 30 },
  { id: "90", label: "90 days", days: 90 },
] as const;

type Gate = { state: "checking" } | { state: "denied"; reason: "signin" | "forbidden" } | { state: "ok"; username: string };

/** Ask the server who this session is. The role is only ever decided there (403 = signed in, not an admin). */
async function checkAdmin(): Promise<Gate> {
  const r = await fetch("/api/admin/me").catch(() => null);
  if (r?.status === 200) {
    const b = (await r.json()) as { user: { username: string } };
    return { state: "ok", username: b.user.username };
  }
  return { state: "denied", reason: r?.status === 403 ? "forbidden" : "signin" };
}

/**
 * The console's own sign-in: the same account sign-in as the game (same rate limit, same HttpOnly session
 * cookie), followed by the server's admin check. There is no admin registration and no client-side role.
 */
function AdminSignIn({ reason, onGate }: { reason: "signin" | "forbidden"; onGate: (g: Gate) => void }) {
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.login(identifier.trim(), password);
      setPassword("");
      onGate(await checkAdmin());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't sign in. Try again.");
    } finally {
      setBusy(false);
    }
  };
  const signOut = async () => {
    setBusy(true);
    await api.logout().catch(() => null);
    setBusy(false);
    onGate({ state: "denied", reason: "signin" });
  };
  if (reason === "forbidden")
    return (
      <main className="adm-gate">
        <div className="adm-gate-card">
          <ShieldAlert size={28} aria-hidden="true" />
          <h1>Admins only</h1>
          <p>This account doesn&apos;t have access to the PHLife console. Sign out to use an administrator account.</p>
          <div className="adm-gate-actions">
            <button type="button" className="adm-btn primary" onClick={() => void signOut()} disabled={busy}>
              Sign out
            </button>
            <a className="adm-btn" href="/">
              Back to PHLife
            </a>
          </div>
        </div>
      </main>
    );
  return (
    <main className="adm-gate">
      <form className="adm-gate-card adm-signin" onSubmit={(e) => void submit(e)} aria-labelledby="adm-signin-title" aria-busy={busy}>
        <ShieldCheck size={28} aria-hidden="true" />
        <h1 id="adm-signin-title">PHLife Console</h1>
        <p>Sign in with an administrator account.</p>
        <label className="adm-field">
          <span>Username or email</span>
          <input name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} required value={identifier} onChange={(e) => setIdentifier(e.target.value)} />
        </label>
        <label className="adm-field">
          <span>Password</span>
          <input name="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {error && (
          <p className="adm-error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="adm-btn primary wide" disabled={busy || !identifier.trim() || !password}>
          {busy ? "Signing in…" : "Sign in"}
        </button>
        <a className="adm-link" href="/">
          Back to PHLife
        </a>
      </form>
    </main>
  );
}
type Load<T> = { state: "loading" } | { state: "error"; message: string } | { state: "ready"; data: T; section: Section };

const fmt = new Intl.NumberFormat("en-NG");
const num = (v: number | null | undefined) => (v == null ? "—" : fmt.format(v));
const naira = (v: number) => `₦${fmt.format(v)}`;
const pct = (v: number | null) => (v == null ? "—" : `${Math.round(v * 100)}%`);
const isoDay = (d: Date) => d.toISOString().slice(0, 10);

export default function AdminPage() {
  const [gate, setGate] = useState<Gate>({ state: "checking" });
  const [section, setSection] = useState<Section>("overview");
  const [preset, setPreset] = useState<string>("30");
  const [custom, setCustom] = useState<{ from: string; to: string }>(() => ({ from: isoDay(new Date(Date.now() - 30 * 86_400_000)), to: isoDay(new Date()) }));
  const [page, setPage] = useState(0);
  const [nonce, setNonce] = useState(0);
  const [load, setLoad] = useState<Load<unknown>>({ state: "loading" });
  /** Player metrics leave out accounts tagged as test accounts unless this is on. */
  const [includeTest, setIncludeTest] = useState(false);

  useEffect(() => {
    void checkAdmin().then(setGate);
  }, []);

  const range = useMemo(() => {
    if (preset === "custom") return { from: new Date(`${custom.from}T00:00:00`), to: new Date(`${custom.to}T23:59:59`) };
    const days = PRESETS.find((p) => p.id === preset)!.days;
    const to = new Date();
    return { from: new Date(to.getTime() - days * 86_400_000), to };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- "now" is refreshed by the reload button (nonce)
  }, [preset, custom, nonce]);

  const fetchSection = useCallback(async () => {
    if (gate.state !== "ok") return;
    setLoad({ state: "loading" });
    const qs = section === "audit" ? `?page=${page}` : `?from=${encodeURIComponent(range.from.toISOString())}&to=${encodeURIComponent(range.to.toISOString())}${includeTest ? "&includeTest=1" : ""}`;
    try {
      const r = await fetch(`/api/admin/${section}${qs}`);
      const body = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error((body as { error?: { message?: string } }).error?.message ?? `Request failed (${r.status})`);
      setLoad({ state: "ready", data: body, section });
    } catch (e) {
      setLoad({ state: "error", message: e instanceof Error ? e.message : "Couldn't load this section." });
    }
  }, [gate.state, section, page, range, includeTest]);
  useEffect(() => {
    void fetchSection();
  }, [fetchSection]);

  if (gate.state === "checking") return <main className="adm-gate" role="status">Checking access…</main>;
  if (gate.state === "denied") return <AdminSignIn reason={gate.reason} onGate={setGate} />;

  const title = SECTIONS.find((s) => s.id === section)!.label;
  return (
    <div className="adm">
      <aside className="adm-side" aria-label="Sections">
        <div className="adm-brand">
          PHLife <span>Console</span>
        </div>
        <nav>
          {SECTIONS.map((s) => (
            <button key={s.id} className="adm-nav" aria-current={section === s.id ? "page" : undefined} onClick={() => (setSection(s.id), setPage(0))}>
              {s.icon}
              {s.label}
            </button>
          ))}
        </nav>
        <p className="adm-who">
          Signed in as <b>{gate.username}</b> · read-only
        </p>
        <button
          type="button"
          className="adm-nav adm-signout"
          onClick={() => {
            // Ends the session on the server (the cookie is cleared and the session row deleted).
            void api.logout().finally(() => setGate({ state: "denied", reason: "signin" }));
          }}
        >
          <LogOut size={17} aria-hidden="true" />
          Sign out
        </button>
      </aside>
      <main className="adm-main">
        <header className="adm-head">
          <h1>{title}</h1>
          {section !== "audit" && (
            <div className="adm-range" role="group" aria-label="Date range">
              <div className="adm-seg">
                {PRESETS.map((p) => (
                  <button key={p.id} aria-pressed={preset === p.id} onClick={() => setPreset(p.id)}>
                    {p.label}
                  </button>
                ))}
                <button aria-pressed={preset === "custom"} onClick={() => setPreset("custom")}>
                  Custom
                </button>
              </div>
              {preset === "custom" && (
                <span className="adm-dates">
                  <label>
                    From <input type="date" value={custom.from} max={custom.to} onChange={(e) => setCustom({ ...custom, from: e.target.value })} />
                  </label>
                  <label>
                    To <input type="date" value={custom.to} min={custom.from} onChange={(e) => setCustom({ ...custom, to: e.target.value })} />
                  </label>
                </span>
              )}
            </div>
          )}
          {section !== "audit" && section !== "health" && (
            <label className="adm-toggle" title="Test accounts are tagged users.is_test (for example stg_ and e2e_ accounts on staging)">
              <input type="checkbox" checked={includeTest} onChange={(e) => setIncludeTest(e.target.checked)} /> Include test accounts
            </label>
          )}
          <button className="adm-icon" aria-label="Reload" onClick={() => setNonce((x) => x + 1)}>
            <RefreshCw size={16} />
          </button>
        </header>
        {(load.state === "loading" || (load.state === "ready" && load.section !== section)) && <Skeleton />}
        {load.state === "error" && (
          <div className="adm-error" role="alert">
            <p>{load.message}</p>
            <button className="adm-btn" onClick={() => void fetchSection()}>
              Try again
            </button>
          </div>
        )}
        {load.state === "ready" && load.section === section && (
          <div className="adm-body" key={section}>
            {section === "overview" && <Overview d={load.data as OverviewData} />}
            {section === "features" && <Features d={load.data as FeaturesData} />}
            {section === "economy" && <Economy d={load.data as EconomyData} />}
            {section === "billing" && <Billing d={load.data as BillingData} />}
            {section === "activity" && <ActivityView d={load.data as ActivityData} />}
            {section === "business" && <Business d={load.data as BusinessData} />}
            {section === "health" && <Health d={load.data as HealthData} />}
            {section === "audit" && <Audit d={load.data as AuditData} page={page} setPage={setPage} />}
            {section === "reports" && <Reports d={load.data as ReportsData} reload={() => setNonce((n) => n + 1)} />}
            {section === "ads" && <AdReview d={load.data as AdsData} reload={() => setNonce((n) => n + 1)} />}
          </div>
        )}
      </main>
    </div>
  );
}

// ---------------------------------------------------------------- building blocks

type Source = "ledger" | "table" | "server" | "client" | "live";
const SOURCE_LABEL: Record<Source, string> = { ledger: "Ledger (authoritative)", table: "Game records (authoritative)", server: "Server events", client: "Client-reported (sampled)", live: "Live" };
function Badge({ s }: { s: Source }) {
  return <span className={`adm-badge ${s}`}>{SOURCE_LABEL[s]}</span>;
}
function Stat({ label, value, hint, source }: { label: string; value: string; hint?: string; source?: Source }) {
  return (
    <div className="adm-stat">
      <span className="adm-stat-label">{label}</span>
      <b className="num">{value}</b>
      {hint && <small>{hint}</small>}
      {source && <Badge s={source} />}
    </div>
  );
}
function Card({ title, source, children, wide }: { title: string; source?: Source; children: React.ReactNode; wide?: boolean }) {
  return (
    <section className={`adm-card${wide ? " wide" : ""}`}>
      <header>
        <h2>{title}</h2>
        {source && <Badge s={source} />}
      </header>
      {children}
    </section>
  );
}
function Empty({ children = "No data in this range." }: { children?: React.ReactNode }) {
  return <p className="adm-empty">{children}</p>;
}
function Skeleton() {
  return (
    <div className="adm-body" aria-busy="true" aria-label="Loading">
      <div className="adm-grid">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="adm-stat skeleton" />
        ))}
      </div>
      <div className="adm-card skeleton tall" />
    </div>
  );
}
/** A compact bar chart (SVG, no library). */
function Bars({ data, label }: { data: { x: string; y: number }[]; label: string }) {
  if (!data.length) return <Empty />;
  const max = Math.max(1, ...data.map((d) => d.y));
  const w = 100 / data.length;
  // Dates: label every bar on short ranges, otherwise about seven evenly spaced days. Categories: all of them.
  const dates = /^\d{4}-\d{2}-\d{2}/.test(data[0]!.x);
  const step = dates ? Math.max(1, Math.ceil(data.length / 7)) : 1;
  const day = (x: string) => {
    const d = new Date(`${x.slice(0, 10)}T12:00:00Z`);
    return Number.isNaN(d.getTime()) ? x : d.toLocaleDateString(undefined, { day: "numeric", month: "short", timeZone: "UTC" });
  };
  return (
    <div>
      <svg className="adm-bars" viewBox="0 0 100 40" preserveAspectRatio="none" role="img" aria-label={`${label}: ${data.map((d) => `${d.x} ${d.y}`).join(", ")}`}>
        {data.map((d, i) => {
          const h = (d.y / max) * 36;
          return (
            <rect key={d.x} x={i * w + w * 0.15} y={40 - h} width={w * 0.7} height={h} rx={0.6}>
              <title>{`${d.x}: ${fmt.format(d.y)}`}</title>
            </rect>
          );
        })}
      </svg>
      <div className="adm-bars-x" aria-hidden="true">
        {data.map((d, i) => (
          <span key={d.x} style={{ width: `${w}%` }} title={dates ? undefined : d.x}>
            {i % step === 0 ? (dates ? day(d.x) : d.x) : ""}
          </span>
        ))}
      </div>
    </div>
  );
}
function Table<T>({ rows, cols, empty, pageSize = 10 }: { rows: T[]; cols: { h: string; v: (r: T) => React.ReactNode; num?: boolean }[]; empty?: string; pageSize?: number }) {
  const [p, setP] = useState(0);
  if (!rows.length) return <Empty>{empty}</Empty>;
  const pages = Math.ceil(rows.length / pageSize);
  const shown = rows.slice(p * pageSize, (p + 1) * pageSize);
  return (
    <>
      <div className="adm-table-wrap">
        <table className="adm-table">
          <thead>
            <tr>
              {cols.map((c) => (
                <th key={c.h} className={c.num ? "num" : undefined}>
                  {c.h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((r, i) => (
              <tr key={i}>
                {cols.map((c) => (
                  <td key={c.h} className={c.num ? "num" : undefined}>
                    {c.v(r)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pages > 1 && (
        <div className="adm-pager">
          <button disabled={p === 0} onClick={() => setP(p - 1)}>
            Previous
          </button>
          <span>
            {p + 1} / {pages}
          </span>
          <button disabled={p + 1 >= pages} onClick={() => setP(p + 1)}>
            Next
          </button>
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------- sections

interface OverviewData {
  trackingStartedAt: string | null;
  users: number;
  characters: number;
  newUsers: number;
  activeUsers: number;
  dau: number;
  wau: number;
  mau: number;
  onlineNow: number;
  logins: number;
  realtimeConnections: number;
  retentionD7: { cohort: number; retained: number; rate: number | null };
  activeSeries: { day: string; users: number }[];
  testAccounts?: { tagged: number; included: boolean };
}
function Overview({ d }: { d: OverviewData }) {
  return (
    <>
      {d.testAccounts && d.testAccounts.tagged > 0 && (
        <p className="adm-note" data-testid="test-accounts-note">
          {d.testAccounts.included ? `Including ${num(d.testAccounts.tagged)} test account(s).` : `${num(d.testAccounts.tagged)} test account(s) are left out of these figures.`} Turn on “Include test accounts” to count them.
        </p>
      )}
      <p className="adm-note">Usage tracking began {d.trackingStartedAt ? new Date(d.trackingStartedAt).toLocaleString() : "recently"}. Earlier activity appears only where the game already kept records (accounts, ledger).</p>
      <div className="adm-grid">
        <Stat label="Registered accounts" value={num(d.users)} hint={`${num(d.characters)} with a character`} source="table" />
        <Stat label="New accounts" value={num(d.newUsers)} hint="in range" source="table" />
        <Stat label="Active users" value={num(d.activeUsers)} hint="any recorded activity (events or ledger)" source="server" />
        <Stat label="Online now" value={num(d.onlineNow)} hint="connected to the world" source="live" />
        <Stat label="DAU / WAU / MAU" value={`${num(d.dau)} / ${num(d.wau)} / ${num(d.mau)}`} hint="as of range end · events or ledger" source="server" />
        <Stat label="Sign-ins" value={num(d.logins)} source="server" />
        <Stat label="World connections" value={num(d.realtimeConnections)} source="server" />
        <Stat label="Day-7 retention" value={pct(d.retentionD7.rate)} hint={d.retentionD7.rate == null ? `needs ≥ 10 accounts at least 7 days old (have ${d.retentionD7.cohort})` : `${d.retentionD7.retained} of ${d.retentionD7.cohort}`} source="server" />
      </div>
      <Card title="Daily active users" source="server" wide>
        <Bars data={d.activeSeries.map((x) => ({ x: x.day, y: x.users }))} label="Daily active users" />
      </Card>
    </>
  );
}

interface FeaturesData {
  features: { feature: string; kind: string; uses: number; users: number }[];
  apps: { app: string; name: string; uses: number; users: number }[];
  trend: { day: string; name: string; uses: number }[];
}
function Features({ d }: { d: FeaturesData }) {
  const src = (k: string): Source => (k === "authoritative" ? "table" : k === "server event" ? "server" : "client");
  const phone = d.trend.filter((t) => t.name === "phone.open").map((t) => ({ x: t.day, y: t.uses }));
  return (
    <>
      <Card title="Feature adoption" wide>
        <Table
          rows={[...d.features].sort((a, b) => b.uses - a.uses)}
          pageSize={20}
          cols={[
            { h: "Feature", v: (r) => r.feature },
            { h: "Uses", v: (r) => num(r.uses), num: true },
            { h: "Unique users", v: (r) => num(r.users), num: true },
            { h: "Source", v: (r) => <Badge s={src(r.kind)} /> },
          ]}
        />
      </Card>
      <div className="adm-cols">
        <Card title="Phone apps launched" source="client">
          <Table rows={d.apps} empty="No app launches recorded in this range." cols={[{ h: "App", v: (r) => r.name }, { h: "Launches", v: (r) => num(r.uses), num: true }, { h: "Users", v: (r) => num(r.users), num: true }]} />
        </Card>
        <Card title="Phone opened per day" source="client">
          <Bars data={phone} label="Phone opened per day" />
        </Card>
      </div>
    </>
  );
}

interface EconomyData {
  currency: string;
  held: number;
  characters: number;
  credited: number;
  spent: number;
  entries: number;
  byKind: { kind: string; credited: number; spent: number; entries: number }[];
  transfers: { count: number; volume: number; senders: number; recipients: number; rejected: { code: string; count: number }[] };
  reconciliation: { checked: number; mismatched: number };
  topRewardEarners?: { username: string; total: number; entries: number; share: number | null; test: boolean }[];
  daily: { day: string; credited: number; spent: number }[];
}
function Economy({ d }: { d: EconomyData }) {
  return (
    <>
      <p className="adm-note">All figures are {d.currency}, from the ledger. Real payments are on the Top-ups page and are never added here.</p>
      <div className="adm-grid">
        <Stat label="Held by players now" value={naira(d.held)} hint={`${num(d.characters)} characters`} source="ledger" />
        <Stat label="Credited" value={naira(d.credited)} hint="in range" source="ledger" />
        <Stat label="Spent" value={naira(d.spent)} hint="in range" source="ledger" />
        <Stat label="Ledger entries" value={num(d.entries)} source="ledger" />
        <Stat label="Transfers" value={num(d.transfers.count)} hint={`${naira(d.transfers.volume)} moved · ${d.transfers.senders} senders`} source="table" />
        <Stat
          label="Reconciliation"
          value={d.reconciliation.mismatched === 0 ? "Balanced" : `${d.reconciliation.mismatched} mismatched`}
          hint={`${num(d.reconciliation.checked)} balances checked against their latest ledger entry`}
          source="ledger"
        />
      </div>
      <div className="adm-cols">
        <Card title="Daily credits" source="ledger">
          <Bars data={d.daily.map((x) => ({ x: x.day, y: x.credited }))} label="Daily credits" />
        </Card>
        <Card title="Daily spending" source="ledger">
          <Bars data={d.daily.map((x) => ({ x: x.day, y: x.spent }))} label="Daily spending" />
        </Card>
      </div>
      <Card title="Flows by ledger kind" source="ledger" wide>
        <Table rows={d.byKind} cols={[{ h: "Kind", v: (r) => <code>{r.kind}</code> }, { h: "Credited", v: (r) => naira(r.credited), num: true }, { h: "Spent", v: (r) => naira(r.spent), num: true }, { h: "Entries", v: (r) => num(r.entries), num: true }]} />
      </Card>
      <Card title="Top automatic-reward earners" source="ledger">
        <p className="adm-note">Daily check-ins, goal rewards and Cityboy payouts in this range. One account taking a large share can mean a farming loop.</p>
        <Table
          rows={d.topRewardEarners ?? []}
          empty="No automatic rewards in this range."
          cols={[
            { h: "Player", v: (r) => (r.test ? `${r.username} (test)` : r.username) },
            { h: "Rewards", v: (r) => naira(r.total), num: true },
            { h: "Entries", v: (r) => num(r.entries), num: true },
            { h: "Share", v: (r) => pct(r.share), num: true },
          ]}
        />
      </Card>
      <Card title="Rejected transfers" source="server">
        <Table rows={d.transfers.rejected} empty="No rejected transfers in this range." cols={[{ h: "Reason", v: (r) => <code>{r.code}</code> }, { h: "Count", v: (r) => num(r.count), num: true }]} />
      </Card>
    </>
  );
}

interface BillingRow {
  status: string;
  orders: number;
  paymentAmountNgn: number;
  gameMoneyAward: number;
}
interface BillingData {
  configuredMode: string;
  enabled: boolean;
  note: string;
  test: BillingRow[];
  live: BillingRow[];
  verifiedCredits: { gameMoney: number; count: number };
}
function Billing({ d }: { d: BillingData }) {
  const cols = [
    { h: "Status", v: (r: BillingRow) => r.status },
    { h: "Orders", v: (r: BillingRow) => num(r.orders), num: true },
    { h: "Payment amount (NGN)", v: (r: BillingRow) => `NGN ${fmt.format(r.paymentAmountNgn)}`, num: true },
    { h: "Game money awarded", v: (r: BillingRow) => naira(r.gameMoneyAward), num: true },
  ];
  return (
    <>
      <div className="adm-banner test">TEST MODE DATA — no real money. {d.note}</div>
      <div className="adm-grid">
        <Stat label="Billing" value={d.enabled ? "Enabled" : "Not configured"} hint={`mode: ${d.configuredMode}`} />
        <Stat label="Verified credits" value={num(d.verifiedCredits.count)} hint={`${naira(d.verifiedCredits.gameMoney)} game money`} source="ledger" />
      </div>
      <Card title="Test-mode orders" source="table" wide>
        <Table rows={d.test} empty="No test orders in this range." cols={cols} />
      </Card>
      <Card title="Live orders" source="table" wide>
        {d.live.length ? <Table rows={d.live} cols={cols} /> : <Empty>No live integration is enabled, so there are no live orders.</Empty>}
      </Card>
    </>
  );
}

interface ActivityData {
  venues: { venue: string; name: string; visits: number; users: number }[];
  districts: { district: string; visits: number }[];
  travelModes: { mode: string; rides: number; fares: number }[];
  flights: { kind: string; status: string; count: number }[];
  lifePaths: { path: string; characters: number }[];
}
function ActivityView({ d }: { d: ActivityData }) {
  return (
    <div className="adm-cols">
      <Card title="Most visited places" source="server">
        <Table rows={d.venues} empty="No venue visits recorded in this range." cols={[{ h: "Place", v: (r) => r.name }, { h: "Visits", v: (r) => num(r.visits), num: true }, { h: "Visitors", v: (r) => num(r.users), num: true }]} />
      </Card>
      <Card title="Districts" source="server">
        <Bars data={d.districts.map((x) => ({ x: x.district, y: x.visits }))} label="Visits by district" />
        <Table rows={d.districts} cols={[{ h: "District", v: (r) => r.district }, { h: "Visits", v: (r) => num(r.visits), num: true }]} />
      </Card>
      <Card title="Travel modes" source="table">
        <Table rows={d.travelModes} empty="No rides in this range." cols={[{ h: "Mode", v: (r) => r.mode }, { h: "Rides", v: (r) => num(r.rides), num: true }, { h: "Fares", v: (r) => naira(r.fares), num: true }]} />
      </Card>
      <Card title="Flights" source="table">
        <Table rows={d.flights} empty="No flights booked in this range." cols={[{ h: "Kind", v: (r) => r.kind }, { h: "Status", v: (r) => r.status }, { h: "Count", v: (r) => num(r.count), num: true }]} />
      </Card>
      <Card title="Career paths (all characters)" source="table">
        <Table rows={d.lifePaths} cols={[{ h: "Life path", v: (r) => r.path }, { h: "Characters", v: (r) => num(r.characters), num: true }]} />
      </Card>
    </div>
  );
}

interface BusinessData {
  companies: { total: number; new: number; byCategory: { category: string; count: number }[] };
  vacancies: { posted: number; open: number };
  funnel: { applied: number; shortlisted: number; accepted: number; rejected: number; withdrawn: number; pending: number };
  hires: number;
  cvs: { total: number; updatedInRange: number };
}
function Business({ d }: { d: BusinessData }) {
  const f = d.funnel;
  const steps = [
    { x: "Applied", y: f.applied },
    { x: "Shortlisted", y: f.shortlisted + f.accepted },
    { x: "Hired", y: f.accepted },
  ];
  return (
    <>
      <div className="adm-grid">
        <Stat label="Companies" value={num(d.companies.total)} hint={`${num(d.companies.new)} new in range`} source="table" />
        <Stat label="Jobs posted" value={num(d.vacancies.posted)} hint={`${num(d.vacancies.open)} still open`} source="table" />
        <Stat label="Applications" value={num(f.applied)} hint={`${f.pending} awaiting a decision · ${f.withdrawn} withdrawn`} source="table" />
        <Stat label="Hires" value={num(d.hires)} source="table" />
        <Stat label="CVs on file" value={num(d.cvs.total)} hint={`${num(d.cvs.updatedInRange)} updated in range · metadata only`} source="table" />
      </div>
      <div className="adm-cols">
        <Card title="Hiring funnel" source="table">
          <Bars data={steps} label="Hiring funnel" />
          <Table rows={steps} cols={[{ h: "Stage", v: (r) => r.x }, { h: "Applications", v: (r) => num(r.y), num: true }]} />
        </Card>
        <Card title="Companies by category" source="table">
          <Table rows={d.companies.byCategory} empty="No companies yet." cols={[{ h: "Category", v: (r) => r.category }, { h: "Companies", v: (r) => num(r.count), num: true }]} />
        </Card>
      </div>
    </>
  );
}

interface HealthData {
  onlineNow: number;
  rooms: { id: string; players: number }[];
  connections: number;
  disconnects: number;
  clientReconnects: number;
  apiErrors: number;
  mail?: { sent: number; failed: number };
  errorCodes: { code: string; count: number }[];
  clientFaults: { kind: string; count: number }[];
  faultDevices?: { kind: string; quality: string | null; gpu: string | null; touch: boolean; mp: number | null; count: number }[];
  loadedDevices?: { quality: string | null; gpu: string | null; touch: boolean; count: number; avgSecs: number | null }[];
  system?: {
    game: { env: string; commit: string | null; startedAt: string; uptimeSeconds: number; node: string };
    database: { kind: string; reachable: boolean; pingMs: number | null; sizeMb: number | null; migrations: { applied: number | null; latest: string | null }; quota: string };
    mail: { configured: boolean; note?: string; login?: { state: "unchecked" | "ok" | "failed"; code?: string } };
    backups: string;
    retention?: { enforced: boolean; last: { at: string; counts: Record<string, number> } | null };
  };
  rides: { cancelled: number; stuck: number };
  flights: { missed: number; cancelled: number };
}
const uptime = (s: number) => (s < 3600 ? `${Math.round(s / 60)} min` : s < 172_800 ? `${Math.round(s / 3600)} h` : `${Math.round(s / 86_400)} days`);
function System({ s, sent, failed }: { s: NonNullable<HealthData["system"]>; sent: number; failed: number }) {
  const web = process.env.NEXT_PUBLIC_BUILD_COMMIT || null;
  return (
    <Card title="This deployment" source="server" wide>
      <dl className="adm-sys">
        <dt>Environment</dt>
        <dd>{s.game.env}</dd>
        <dt>Game service</dt>
        <dd>
          {s.game.commit ? <code>{s.game.commit}</code> : "commit unknown (not set by the host)"} · up {uptime(s.game.uptimeSeconds)} · Node {s.game.node}
        </dd>
        <dt>Web service</dt>
        <dd>{web ? <code>{web}</code> : "commit unknown (not set at build time)"}{web && s.game.commit && web !== s.game.commit ? " · differs from the game service" : ""}</dd>
        <dt>Database</dt>
        <dd>
          {s.database.reachable ? `${s.database.kind === "pg" ? "PostgreSQL" : "PGlite (local)"} · ${s.database.pingMs} ms` : "Not reachable"}
          {s.database.sizeMb != null ? ` · ${num(s.database.sizeMb)} MB` : ""} · migrations {num(s.database.migrations.applied)}
          {s.database.migrations.latest ? ` (latest ${s.database.migrations.latest.replace(/\.sql$/, "")})` : ""}
        </dd>
        <dt>Database quota</dt>
        <dd>{s.database.quota}</dd>
        <dt>Backups</dt>
        <dd>{s.backups}</dd>
        <dt>Retention clean-up</dt>
        <dd>
          {s.retention?.enforced ? "Enforced daily" : "Dry run (RETENTION_ENFORCE is off: nothing is deleted)"}
          {s.retention?.last
            ? ` · last run ${new Date(s.retention.last.at).toLocaleString("en-NG")}: ${Object.entries(s.retention.last.counts)
                .map(([k, n]) => `${k.replace(/_/g, " ")} ${num(n)}`)
                .join(", ")}`
            : " · first run 5 minutes after start"}
        </dd>
        <dt>Account email</dt>
        <dd>
          {s.mail.configured
            ? `Configured · provider login ${s.mail.login?.state === "ok" ? "accepted" : s.mail.login?.state === "failed" ? `rejected (${s.mail.login.code})` : "not checked yet"} · ${num(sent)} sent, ${num(failed)} failed in this range`
            : `Not configured: ${s.mail.note}`}
        </dd>
      </dl>
    </Card>
  );
}
function Health({ d }: { d: HealthData }) {
  return (
    <>
      {d.system && <System s={d.system} sent={d.mail?.sent ?? 0} failed={d.mail?.failed ?? 0} />}
      <div className="adm-grid">
        <Stat label="Online now" value={num(d.onlineNow)} hint={`${d.rooms.length} rooms`} source="live" />
        <Stat label="World connections" value={num(d.connections)} hint={`${num(d.disconnects)} disconnects`} source="server" />
        <Stat label="Client reconnects" value={num(d.clientReconnects)} source="client" />
        <Stat label="Server errors (5xx)" value={num(d.apiErrors)} source="server" />
        <Stat label="Rides cancelled / stuck" value={`${num(d.rides.cancelled)} / ${num(d.rides.stuck)}`} source="table" />
        <Stat label="Flights missed / cancelled" value={`${num(d.flights.missed)} / ${num(d.flights.cancelled)}`} source="table" />
      </div>
      <div className="adm-cols">
        <Card title="Rooms" source="live">
          <Table rows={d.rooms} empty="Nobody is connected right now." cols={[{ h: "Room", v: (r) => <code>{r.id}</code> }, { h: "Players", v: (r) => num(r.players), num: true }]} />
        </Card>
        <Card title="Client-reported faults" source="client">
          <Table rows={d.clientFaults} empty="No rendering or script faults reported in this range." cols={[{ h: "Kind", v: (r) => <code>{r.kind}</code> }, { h: "Count", v: (r) => num(r.count), num: true }]} />
          {(d.faultDevices?.length ?? 0) > 0 && (
            <Table
              rows={d.faultDevices!}
              empty=""
              cols={[
                { h: "Fault", v: (r) => <code>{r.kind}</code> },
                { h: "Device", v: (r) => `${r.gpu ?? "?"} · ${r.touch ? "touch" : "mouse"} · ${r.quality ?? "?"}` },
                { h: "Canvas MP", v: (r) => (r.mp === null ? "–" : r.mp.toFixed(1)), num: true },
                { h: "Count", v: (r) => num(r.count), num: true },
              ]}
            />
          )}
        </Card>
        <Card title="Finished world loads" source="client">
          <Table
            rows={d.loadedDevices ?? []}
            empty="No finished loads reported in this range."
            cols={[
              { h: "Device", v: (r) => `${r.gpu ?? "?"} · ${r.touch ? "touch" : "mouse"} · ${r.quality ?? "?"}` },
              { h: "Loads", v: (r) => num(r.count), num: true },
              { h: "Avg s", v: (r) => (r.avgSecs === null ? "–" : r.avgSecs.toFixed(1)), num: true },
            ]}
          />
        </Card>
        <Card title="Server error codes" source="server">
          <Table rows={d.errorCodes} empty="No server errors in this range." cols={[{ h: "Code", v: (r) => <code>{r.code}</code> }, { h: "Count", v: (r) => num(r.count), num: true }]} />
        </Card>
      </div>
    </>
  );
}

interface AuditData {
  page: number;
  hasMore: boolean;
  entries: { id: string; action: string; at: string; admin: string | null; detail: unknown }[];
}
function Audit({ d, page, setPage }: { d: AuditData; page: number; setPage: (p: number) => void }) {
  return (
    <Card title="Admin access log" wide>
      {d.entries.length ? (
        <div className="adm-table-wrap">
          <table className="adm-table">
            <thead>
              <tr>
                <th>When</th>
                <th>Admin</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {d.entries.map((e) => (
                <tr key={e.id}>
                  <td>{new Date(e.at).toLocaleString()}</td>
                  <td>{e.admin ?? "—"}</td>
                  <td>
                    <code>{e.action}</code>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty>No admin activity yet.</Empty>
      )}
      <div className="adm-pager">
        <button disabled={page === 0} onClick={() => setPage(page - 1)}>
          Newer
        </button>
        <span>Page {page + 1}</span>
        <button disabled={!d.hasMore} onClick={() => setPage(page + 1)}>
          Older
        </button>
      </div>
    </Card>
  );
}

async function post(path: string, body: unknown) {
  const r = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const out = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((out as { error?: { message?: string } }).error?.message ?? `Request failed (${r.status})`);
  return out;
}

interface ReportsData {
  canSecurity: boolean;
  hiddenSecurity: number;
  reports: { id: string; reference: string; category: string; security: boolean; title: string; description: string; steps: string | null; username: string | null; contactEmail: string | null; device: string | null; status: string; adminNote: string | null; createdAt: string }[];
}
/** Public problem/security reports. Text is shown as plain text (React escapes it); nothing is rendered as HTML. */
function Reports({ d, reload }: { d: ReportsData; reload: () => void }) {
  const [msg, setMsg] = useState<string | null>(null);
  const review = async (id: string, status: string) => {
    try {
      await post("/api/admin/reports/review", { id, status });
      setMsg("Saved.");
      reload();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Couldn't save.");
    }
  };
  return (
    <Card title="Problem and security reports" wide>
      {!d.canSecurity && d.hiddenSecurity > 0 && <p className="adm-note">{d.hiddenSecurity} new security report(s) are hidden: your account doesn&apos;t have security access.</p>}
      {msg && <p className="adm-note" role="status">{msg}</p>}
      {d.reports.length === 0 ? (
        <Empty>No reports.</Empty>
      ) : (
        <ul className="adm-reports">
          {d.reports.map((r) => (
            <li key={r.id} className={r.security ? "sec" : undefined}>
              <div className="adm-report-head">
                <code>{r.reference}</code>
                <b>{r.title}</b>
                <span className="adm-pill">{r.security ? "SECURITY" : r.category}</span>
                <span className="adm-pill">{r.status}</span>
                <small>{new Date(r.createdAt).toLocaleString()}</small>
              </div>
              <p style={{ whiteSpace: "pre-wrap" }}>{r.description}</p>
              {r.steps && <p style={{ whiteSpace: "pre-wrap" }}><b>Steps:</b> {r.steps}</p>}
              <small>
                {r.username ? `Username: ${r.username} · ` : ""}
                {r.contactEmail ? `Reply to: ${r.contactEmail} · ` : ""}
                {r.device ? `Device: ${r.device}` : ""}
              </small>
              <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
                {(["triaged", "resolved", "dismissed"] as const).map((s) => (
                  <button key={s} className="adm-btn small" disabled={r.status === s} onClick={() => review(r.id, s)}>
                    Mark {s}
                  </button>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

interface AdsData {
  campaigns: { id: string; board: number; title: string; line: string; colour: string; url: string | null; days: number; cost: number; owner: string; createdAt: string }[];
}
function AdReview({ d, reload }: { d: AdsData; reload: () => void }) {
  const [msg, setMsg] = useState<string | null>(null);
  const act = async (id: string, approve: boolean) => {
    const note = approve ? undefined : window.prompt("Reason shown to the player (optional)") ?? undefined;
    try {
      await post("/api/admin/ads/review", { id, approve, ...(note ? { note } : {}) });
      setMsg(approve ? "Approved: it's on the board now." : "Rejected and refunded.");
      reload();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Couldn't save.");
    }
  };
  return (
    <Card title="Billboard ads waiting for review" wide>
      {msg && <p className="adm-note" role="status">{msg}</p>}
      {d.campaigns.length === 0 ? (
        <Empty>Nothing waiting.</Empty>
      ) : (
        <ul className="adm-reports">
          {d.campaigns.map((a) => (
            <li key={a.id}>
              <div className="adm-report-head">
                <b>{a.title}</b>
                <span className="adm-pill">board {a.board + 1}</span>
                <span className="adm-pill">{a.days} day(s) · {naira(a.cost)}</span>
                <small>by {a.owner}</small>
              </div>
              <p>{a.line}</p>
              {a.url && (
                <small>
                  Link: <code>{a.url}</code>
                </small>
              )}
              <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
                <button className="adm-btn small" onClick={() => act(a.id, true)}>
                  Approve
                </button>
                <button className="adm-btn small secondary" onClick={() => act(a.id, false)}>
                  Reject &amp; refund
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
