import type {
  AirportCode,
  BillingConfigDTO,
  CharacterDTO,
  CouncilDTO,
  NotificationDTO,
  JourneyView,
  LedgerEntryDTO,
  LifePathId,
  OrderDTO,
  PlacedFurniture,
  PropertyListing,
  Question,
  TopUpPackage,
  PlayerSettings,
} from "@phlife/shared";

export interface PinStatus {
  enabled: boolean;
  lockedUntil: string | null;
}
export type FriendState = "none" | "friends" | "requested" | "incoming";
export interface FriendRef {
  userId: string;
  name: string;
}
export interface DmThreadSummary {
  userId: string;
  name: string;
  last: string;
  lastMine: boolean;
  at: string;
  unread: number;
}
export interface DmThread {
  with: { userId: string; name: string; friend: FriendState; canMessage: boolean; reason: string | null };
  messages: { id: string; mine: boolean; text: string; at: string }[];
}
export interface Neighbour {
  userId: string;
  name: string;
  home: string;
  kind: string;
  district: string;
  door: { x: number; z: number };
  visitors: "nobody" | "friends" | "everyone";
  friend: boolean;
  canVisit: boolean;
  atHome: boolean;
}
export interface LiveAd {
  id: string;
  board: number;
  title: string;
  line: string;
  colour: string;
  url: string | null;
  advertiser: string;
  endsAt: string;
}
export interface AdCampaignDTO {
  id: string;
  board: number;
  title: string;
  line: string;
  colour: string;
  url: string | null;
  days: number;
  cost: number;
  status: string;
  reviewNote: string | null;
  startsAt: string | null;
  endsAt: string | null;
  createdAt: string;
}

export interface PublicProfile {
  userId: string;
  name: string;
  appearance: CharacterDTO["appearance"];
  outfit: string;
  home: string;
  work: string[];
  occupation: string | null;
  memberSince: string;
}

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

// A sleeping or restarting game server (a hosted instance waking up, a deploy) answers 502/503/504 from the
// proxy in front of it, with no PHLife error body. Those are retried for up to WAKE_BUDGET_MS, and anything on
// screen can show that the server is waking up instead of failing at the first try. Errors the game server
// itself returns (a JSON error body) are never retried.
const WAKE_BUDGET_MS = 90_000;
let waking = false;
const wakeListeners = new Set<(waking: boolean) => void>();
// On hosts that sleep idle services (Render's free plan), a request proxied from the web service does not wake
// the game service; a direct request to the game's own address does. That address is public already: it is
// the realtime socket's host. So while requests are being retried, ping it (no-cors, no data) every 20 s.
let lastWake = 0;
function wakeGameServer() {
  const ws = process.env.NEXT_PUBLIC_WS_URL;
  if (!ws || typeof fetch !== "function" || Date.now() - lastWake < 20_000) return;
  lastWake = Date.now();
  try {
    const origin = new URL(ws.replace(/^ws/, "http")).origin;
    void fetch(`${origin}/api/health`, { mode: "no-cors", cache: "no-store", credentials: "omit" }).catch(() => undefined);
  } catch {
    // malformed URL: nothing to wake
  }
}
function setWaking(w: boolean) {
  if (w) wakeGameServer();
  if (waking === w) return;
  waking = w;
  for (const fn of wakeListeners) fn(w);
}
/** Subscribe to "the server is waking up" (true while requests are being retried). Returns an unsubscribe. */
export function onServerWaking(fn: (waking: boolean) => void): () => void {
  wakeListeners.add(fn);
  fn(waking);
  return () => wakeListeners.delete(fn);
}
/**
 * Which proxy answers are safe to retry (only ever when the body isn't a PHLife error, which the game server
 * always sends). A GET also on a bare 500: the web proxy answers 500 when its connection to a service that is
 * still starting resets. A POST only on 502/503, where the request can't have reached the server.
 */
export const retryableStatus = (method: "GET" | "POST", status: number) => (method === "GET" ? status === 500 || status === 502 || status === 503 || status === 504 : status === 502 || status === 503);

async function request<T>(method: "GET" | "POST", path: string, body?: unknown, opts: { retryWake?: boolean } = {}): Promise<T> {
  const retry = opts.retryWake ?? method === "GET";
  const started = Date.now();
  let delay = 1500;
  for (;;) {
    let res: Response;
    try {
      res = await fetch(path, {
        method,
        credentials: "same-origin",
        headers: body !== undefined ? { "content-type": "application/json" } : undefined,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
    } catch {
      setWaking(false);
      throw new ApiError(0, "network", "Can't reach the PHLife server. Check that it is running and your connection is on.");
    }
    const data = (await res.json().catch(() => null)) as (T & { error?: { code: string; message: string } }) | null;
    if (retry && !data?.error && retryableStatus(method, res.status) && Date.now() - started + delay < WAKE_BUDGET_MS) {
      setWaking(true);
      await new Promise((r) => setTimeout(r, delay));
      delay = Math.min(delay * 1.6, 8000);
      continue;
    }
    setWaking(false);
    if (!res.ok) {
      if (res.status >= 500 && !data?.error) throw new ApiError(res.status, "server", "The game server is unavailable right now. Please try again in a minute.");
      throw new ApiError(res.status, data?.error?.code ?? "error", data?.error?.message ?? `Request failed (${res.status}).`);
    }
    return data as T;
  }
}

export interface Me {
  user: { id: string; username: string } | null;
  hasCharacter: boolean;
}

type CharRes = { character: CharacterDTO; message?: string };

export interface TaskRules { minReward: number; maxReward: number; maxOpenPerPoster: number; maxRevisions: number; reviewHours: number; minDays: number; maxDays: number }
export interface TaskListing { id: string; title: string; description: string; category: string; reward: number; deadline: string; postedAt: string; poster: string; applicants: number; myApplication: string | null }
type TaskStatus = "open" | "assigned" | "submitted" | "completed" | "cancelled";
interface TaskBase { id: string; title: string; description: string; category: string; reward: number; status: TaskStatus; escrow: "held" | "paid" | "refunded"; deadline: string; reviewBy: string | null; submission: string | null; reviewNote: string | null; revisions: number; overdue: boolean }
export interface MyTasks {
  posted: (TaskBase & { worker: string | null; applications: { id: string; name: string; note: string; status: string; cv: { headline: string; about: string; experience: { title?: string; org?: string }[] } | null }[] })[];
  working: (TaskBase & { poster: string })[];
  applied: { id: string; title: string; reward: number; poster: string; status: string }[];
}

export interface AmbitionView {
  chosen: boolean;
  ambition: { id: string; name: string; pitch: string } | null;
  milestones?: { id: string; title: string; how: string; value: number; target: number; done: boolean }[];
  next?: string | null;
  done?: number;
}

export const api = {
  me: () => request<Me>("GET", "/api/auth/me"),
  register: (username: string, email: string, password: string, adult: boolean) => request<Me>("POST", "/api/auth/register", { username, email, password, adult }, { retryWake: true }),
  /** Sign in with a username or an email address. */
  login: (identifier: string, password: string) => request<Me>("POST", "/api/auth/login", { identifier, password }, { retryWake: true }),
  recovery: () => request<{ available: boolean; reason: string | null }>("GET", "/api/auth/recovery"),
  recoverWithCode: (username: string, code: string, password: string) => request<{ user: { id: string; username: string }; hasCharacter: boolean; codesLeft: number }>("POST", "/api/auth/recover-with-code", { username, code, password }),
  forgot: (identifier: string) => request<{ ok: boolean; available: boolean; message: string }>("POST", "/api/auth/forgot", { identifier }),
  resetPassword: (token: string, password: string) => request<Me>("POST", "/api/auth/reset", { token, password }),
  account: () => request<{ account: { username: string; email: string | null; createdAt: string }; recovery: boolean }>("GET", "/api/account"),
  changePassword: (current: string, next: string) => request<{ ok: true; message: string }>("POST", "/api/account/password", { current, next }),
  setEmail: (email: string, password: string) => request<{ account: { username: string; email: string | null; createdAt: string } }>("POST", "/api/account/email", { email, password }),
  logout: () => request<{ ok: true }>("POST", "/api/auth/logout", {}),
  /** The public name defaults to the account username; pass a name only to choose a different one. */
  createCharacter: (appearance: CharacterDTO["appearance"], name?: string) => request<CharRes>("POST", "/api/character", name ? { name, appearance } : { appearance }),
  character: () => request<CharRes>("GET", "/api/character"),
  action: (name: string, body: Record<string, unknown> = {}) => request<CharRes>("POST", `/api/actions/${name}`, body),
  ledger: (limit = 30) => request<{ entries: LedgerEntryDTO[] }>("GET", `/api/ledger?limit=${limit}`),
  // Community tasks
  tasks: () => request<{ tasks: TaskListing[]; rules: TaskRules; categories: string[] }>("GET", "/api/tasks"),
  myTasks: () => request<MyTasks>("GET", "/api/tasks/mine"),
  createTask: (body: { title: string; description: string; category: string; reward: number; days: number }) => request<CharRes & { task: string; message: string }>("POST", "/api/tasks", body),
  cancelTask: (taskId: string) => request<CharRes & { message: string }>("POST", "/api/tasks/cancel", { taskId }),
  applyTask: (taskId: string, note: string) => request<{ message: string }>("POST", "/api/tasks/apply", { taskId, note }),
  withdrawTask: (taskId: string) => request<{ message: string }>("POST", "/api/tasks/withdraw", { taskId }),
  acceptApplicant: (taskId: string, applicationId: string) => request<{ message: string }>("POST", "/api/tasks/accept", { taskId, applicationId }),
  leaveTask: (taskId: string) => request<{ message: string }>("POST", "/api/tasks/leave", { taskId }),
  submitTask: (taskId: string, submission: string) => request<{ message: string }>("POST", "/api/tasks/submit", { taskId, submission }),
  reviewTask: (taskId: string, decision: "approve" | "changes", note?: string) => request<CharRes & { message: string }>("POST", "/api/tasks/review", note ? { taskId, decision, note } : { taskId, decision }),
  transfer: (to: string, amount: number) => request<CharRes>("POST", "/api/transfer", { to, amount }),
  council: () => request<{ council: CouncilDTO }>("GET", "/api/council"),
  stand: (slogan: string) => request<{ council: CouncilDTO; character: CharacterDTO }>("POST", "/api/council/stand", { slogan }),
  vote: (candidateId: string) => request<{ council: CouncilDTO }>("POST", "/api/council/vote", { candidateId }),
  setPolicy: (policyId: string) => request<{ council: CouncilDTO }>("POST", "/api/council/policy", { policyId }),
  block: (userId: string, block: boolean) => request<{ blocks: { userId: string; name: string }[] }>("POST", "/api/social/block", { userId, block }),
  blocks: () => request<{ blocks: { userId: string; name: string }[] }>("GET", "/api/social/blocks"),
  report: (userId: string, reason: string, message?: string) =>
    request<{ ok: true; message: string }>("POST", "/api/social/report", { userId, reason, ...(message ? { message } : {}) }),
  player: (id: string) => request<{ player: PublicProfile; blockedByMe: boolean }>("GET", `/api/players/${encodeURIComponent(id)}`),
  ticket: () => request<{ ticket: string }>("GET", "/api/realtime/ticket"),
  config: () => request<{ features: { transfers: boolean; council: boolean }; paymentsEnabled: boolean }>("GET", "/api/config"),

  // ---- City expansion (all amounts and outcomes are decided by the server) ----
  activity: (id: string, score?: number) => request<CharRes>("POST", `/api/activities/${encodeURIComponent(id)}`, score === undefined ? {} : { score }),
  onboarding: () => request<{ questions: Question[]; paths: { id: LifePathId; name: string; blurb: string; firstGoal: string }[] }>("GET", "/api/onboarding"),
  submitOnboarding: (answers: Record<string, string>, path?: LifePathId, ambition?: string) =>
    request<CharRes & { suggestion: unknown }>("POST", "/api/onboarding", { answers, ...(path ? { path } : {}), ...(ambition ? { ambition } : {}) }),
  ambition: () => request<AmbitionView>("GET", "/api/ambition"),
  setAmbition: (ambition: string) => request<AmbitionView>("POST", "/api/ambition", { ambition }),
  setLifePath: (path: LifePathId) => request<CharRes>("POST", "/api/lifepath", { path }),
  properties: () => request<{ properties: PropertyRow[] }>("GET", "/api/properties"),
  acquire: (propertyId: string, mode: "buy" | "rent") => request<CharRes>("POST", "/api/properties/acquire", { propertyId, mode }),
  setHome: (propertyId: string | null) => request<CharRes>("POST", "/api/properties/home", { propertyId }),
  furniture: () => request<{ furniture: PlacedFurniture[] }>("GET", "/api/furniture"),
  buyFurniture: (itemId: string) => request<CharRes>("POST", "/api/furniture/buy", { itemId }),
  placeFurniture: (itemId: string, x: number, z: number, rot: number) => request<CharRes & { furniture: PlacedFurniture[] }>("POST", "/api/furniture/place", { itemId, x, z, rot }),
  moveFurniture: (id: number, x: number, z: number, rot: number) => request<CharRes & { furniture: PlacedFurniture[] }>("POST", "/api/furniture/move", { id, x, z, rot }),
  removeFurniture: (id: number) => request<CharRes & { furniture: PlacedFurniture[] }>("POST", "/api/furniture/remove", { id }),
  bankRecipient: (name: string) => request<{ found: boolean; name?: string; self?: boolean }>("GET", `/api/bank/recipient?name=${encodeURIComponent(name)}`),
  bankTransfer: (to: string, amount: number, note: string | undefined, requestId: string, pin?: string) =>
    request<{ duplicate: boolean; receipt: Receipt; character: CharacterDTO }>("POST", "/api/bank/transfer", { to, amount, ...(note ? { note } : {}), requestId, ...(pin ? { pin } : {}) }),
  bankHistory: () => request<{ transfers: Receipt[] }>("GET", "/api/bank/transfers"),
  createShare: (body: { kind: "place" | "position"; placeId?: string; message?: string; hours?: number }) => request<{ token: string; label: string; expiresAt: string }>("POST", "/api/share", body),
  shares: () => request<{ shares: { token: string; kind: string; label: string; message: string | null; expiresAt: string; revoked: boolean }[] }>("GET", "/api/share"),
  revokeShare: (token: string) => request<{ ok: true }>("POST", `/api/share/${encodeURIComponent(token)}/revoke`, {}),
  resolveShare: (token: string) => request<{ share: SharePreview }>("GET", `/api/share/${encodeURIComponent(token)}`),
  vacancies: () => request<{ vacancies: Vacancy[]; companyFee: number }>("GET", "/api/jobs/vacancies"),
  myApplications: () => request<{ applications: MyApplication[] }>("GET", "/api/jobs/applications"),
  apply: (vacancyId: string, cover: string) => request<{ message: string }>("POST", "/api/jobs/apply", { vacancyId, cover }),
  withdraw: (id: string) => request<{ message: string }>("POST", `/api/jobs/applications/${encodeURIComponent(id)}/withdraw`, {}),
  companyShift: (vacancyId: string) => request<CharRes>("POST", "/api/jobs/shift", { vacancyId }),
  cv: () => request<{ cv: Cv | null; earned: Earned | null }>("GET", "/api/cv"),
  saveCv: (cv: Cv) => request<{ cv: { cv: Cv | null; earned: Earned | null }; message: string }>("POST", "/api/cv", cv),
  myCompanies: () => request<{ companies: OwnedCompany[]; fee: number }>("GET", "/api/companies/mine"),
  registerCompany: (body: { name: string; category: string; description: string; venueId: string }) => request<CharRes & { company: { id: string } }>("POST", "/api/companies", body),
  publishVacancy: (body: { companyId: string; title: string; description: string; requirements: string; employment: string; pay: number; days: number }) => request<{ message: string }>("POST", "/api/companies/vacancies", body),
  closeVacancy: (id: string) => request<{ message: string }>("POST", `/api/companies/vacancies/${encodeURIComponent(id)}/close`, {}),
  decide: (applicationId: string, status: "shortlisted" | "rejected" | "accepted") => request<{ message: string }>("POST", "/api/companies/decide", { applicationId, status }),
  cityboy: () => request<{ best: number; top: { name: string; best: number }[]; rules: { perCoin: number; per100m: number; maxPerRun: number; maxPerDay: number } }>("GET", "/api/cityboy"),
  cityboyStart: () => request<{ runId: string; seed: number }>("POST", "/api/cityboy/start", {}),
  cityboyFinish: (runId: string, distance: number, coins: number) =>
    request<CharRes & { result: { score: number; distance: number; coins: number; reward: number; best: number; clamped: boolean } }>("POST", "/api/cityboy/finish", { runId, distance, coins }),
  useFurniture: (id: number) => request<CharRes>("POST", "/api/furniture/use", { id }),
  stream: (score: number) => request<CharRes & { outcome: { gained: number; tips: number; level: number; setup: number } }>("POST", "/api/creator/stream", { score }),
  quote: (dest: string) => request<RideQuote>("POST", "/api/travel/quote", { dest }),
  ride: (dest: string, mode: string, requestId: string) => request<CharRes & { journey: JourneyView | null }>("POST", "/api/travel/ride", { dest, mode, requestId }),
  skip: () => request<{ ok: true; character: CharacterDTO }>("POST", "/api/travel/skip", {}),
  chopperQuote: (to: string) =>
    request<{ at: string | null; quote: { fare: number; durationMs: number; km: number; to: { name: string } } | null }>("GET", `/api/travel/chopper?to=${encodeURIComponent(to)}`),
  chopper: (to: string, requestId: string) => request<CharRes & { journey: JourneyView | null }>("POST", "/api/travel/chopper", { to, requestId }),
  flights: () => request<FlightBoard>("GET", "/api/flights"),
  bookFlight: (route: string, cabin: string, insurance: boolean, departsAt: number, requestId: string) =>
    request<CharRes & { booking: Booking }>("POST", "/api/flights/book", { route, cabin, insurance, departsAt, requestId }),
  cancelFlight: (bookingId: string) => request<CharRes>("POST", "/api/flights/cancel", { bookingId }),
  board: (bookingId: string) => request<CharRes & { journey: JourneyView | null }>("POST", "/api/flights/board", { bookingId }),
  buyJet: (model: string, name: string, requestId: string) => request<CharRes & { jetId: string }>("POST", "/api/jets/buy", { model, name, requestId }),
  flyJet: (jetId: string, to: AirportCode, requestId: string) => request<CharRes & { journey: JourneyView | null }>("POST", "/api/jets/fly", { jetId, to, requestId }),
  billing: () => request<BillingConfigDTO & { packages: TopUpPackage[]; testMode: true; label: string; state: "test_checkout" | "unavailable"; environment: string }>("GET", "/api/billing/config"),
  orders: () => request<{ orders: OrderDTO[] }>("GET", "/api/billing/orders"),
  checkout: (packageId: string, email: string) => request<{ order: OrderDTO; link: string }>("POST", "/api/billing/checkout", { packageId, email }),
  verifyOrder: (orderId: string) => request<{ order: OrderDTO; credited: boolean; message: string; character: CharacterDTO }>("POST", `/api/billing/orders/${encodeURIComponent(orderId)}/verify`, {}),
  // Settings, security, friends, messages, neighbours, ads, reports
  settings: () => request<{ settings: PlayerSettings }>("GET", "/api/settings"),
  saveSettings: (patch: Partial<Omit<PlayerSettings, "prefs">> & { prefs?: PlayerSettings["prefs"] }) => request<{ settings: PlayerSettings }>("POST", "/api/settings", patch),
  security: () => request<{ pin: PinStatus; sessions: number }>("GET", "/api/security"),
  signOutOthers: () => request<{ signedOut: number; message: string }>("POST", "/api/security/signout-others", {}),
  setPin: (password: string, pin: string) => request<{ pin: PinStatus; message: string }>("POST", "/api/security/pin", { password, pin }),
  removePin: (password: string) => request<{ pin: PinStatus; message: string }>("POST", "/api/security/pin/remove", { password }),
  friends: () => request<{ friends: FriendRef[]; incoming: FriendRef[]; outgoing: FriendRef[] }>("GET", "/api/friends"),
  friendState: (userId: string) => request<{ state: FriendState }>("GET", `/api/friends/state?userId=${encodeURIComponent(userId)}`),
  friendRequest: (userId: string) => request<{ state: FriendState }>("POST", "/api/friends/request", { userId }),
  friendRespond: (userId: string, accept: boolean) => request<{ state: FriendState }>("POST", "/api/friends/respond", { userId, accept }),
  friendRemove: (userId: string) => request<{ state: FriendState }>("POST", "/api/friends/remove", { userId }),
  dmInbox: () => request<{ threads: DmThreadSummary[] }>("GET", "/api/dm"),
  notifications: () => request<{ notifications: NotificationDTO[]; unread: number }>("GET", "/api/notifications"),
  readNotifications: (body: { ids: string[] } | { all: true }) => request<{ unread: number }>("POST", "/api/notifications/read", body),
  dmThread: (userId: string) => request<DmThread>("GET", `/api/dm/thread?with=${encodeURIComponent(userId)}`),
  dmSend: (to: string, text: string) => request<{ message: { id: string; text: string; at: string } }>("POST", "/api/dm", { to, text }),
  neighbours: () => request<{ neighbours: Neighbour[] }>("GET", "/api/neighbours"),
  liveAds: () => request<{ ads: LiveAd[] }>("GET", "/api/ads/live"),
  myAds: () => request<{ campaigns: AdCampaignDTO[] }>("GET", "/api/ads/mine"),
  createAd: (body: { board: number; title: string; line: string; colour: string; url?: string; days: number; requestId: string }) => request<{ campaign: AdCampaignDTO; duplicate: boolean; character: CharacterDTO }>("POST", "/api/ads", body),
  cancelAd: (id: string) => request<{ ok: true; character: CharacterDTO }>("POST", "/api/ads/cancel", { id }),
  publicReport: (body: Record<string, unknown>) => request<{ reference: string; message: string }>("POST", "/api/public/reports", body),
};

export interface Receipt {
  id: string;
  reference: string;
  direction: "sent" | "received";
  counterparty: string;
  amount: number;
  fee: number;
  note: string | null;
  createdAt: string;
}
export interface SharePreview {
  label: string;
  message: string | null;
  sender: string;
  kind: string;
  placeId: string | null;
  x: number;
  z: number;
  expiresAt: string;
}
export interface Vacancy {
  id: string;
  companyId: string;
  company?: string;
  venueId?: string;
  venueName?: string;
  title: string;
  description: string;
  requirements: string;
  employment: string;
  pay: number;
  status: string;
  deadline: string;
}
export interface MyApplication {
  id: string;
  status: string;
  vacancyId: string;
  title: string;
  pay: number;
  company: string;
  venueId: string;
  venueName?: string;
  employed: boolean;
  createdAt: string;
}
export interface CvEntry {
  title: string;
  place: string;
  years: string;
}
export interface Cv {
  headline: string;
  about: string;
  education: CvEntry[];
  experience: CvEntry[];
  goals: string;
}
export interface Earned {
  name: string;
  lifePath: string | null;
  /** Work actually done (empty for a newcomer). */
  work: string[];
  skills: Record<string, number>;
  followers: number;
}
export interface OwnedCompany {
  id: string;
  name: string;
  category: string;
  description: string;
  venueId: string;
  venueName: string;
  vacancies: (Vacancy & { applications: { id: string; applicant: string; status: string; cover: string; cv: (Cv & { earned?: Earned }) | null; createdAt: string }[] })[];
}

export type PropertyRow = PropertyListing & { status: "available" | "owned" | "renting" | "taken"; paidUntil: string | null };

export interface RideQuote {
  dest: { id: string; name: string };
  km: number;
  route: { x: number; z: number }[];
  walk: { durationMs: number };
  options: { mode: string; name: string; blurb: string; fare: number; durationMs: number }[];
}

export interface Booking {
  id: string;
  flightNo: string;
  reference: string;
  kind: "airline" | "jet";
  route: string;
  from: string;
  to: string;
  cabin: string;
  departsAt: string;
  fare: number;
  insuranceFee: number;
  total: number;
  status: string;
  compensation: number;
  createdAt: string;
}

export interface FlightBoard {
  location: AirportCode;
  airports: { code: AirportCode; city: string; name: string; inCity: boolean }[];
  routes: { id: string; from: AirportCode; to: AirportCode; fare: number; minutes: number; journeyMs: number; cabins: { id: string; name: string; perks: string; fare: number; insuranceFee: number; total: number }[] }[];
  departures: string[];
  bookings: Booking[];
  jets: { id: string; model: string; name: string; price: number; trips: number }[];
  jetModels: { id: string; name: string; class: string; price: number; seats: number }[];
  jetTripFee: number;
  insurance: { rate: number; payout: number; note: string };
  airline: { name: string; code: string };
  destinations: Record<string, string>;
  modifiers: string;
}

/** A fresh id for one confirm button press; retries of the same press reuse it. */
export const newRequestId = () => (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`).replace(/[^A-Za-z0-9_-]/g, "");
