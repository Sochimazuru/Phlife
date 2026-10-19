import express, { type NextFunction, type Request, type Response } from "express";
import { RecoverWithCodeInput, recoverWithCode } from "../services/recovery";
import { ReadInput, listNotifications, markRead, noticeScope } from "../services/notifications";
import { z } from "zod";
import type { Config } from "../config";
import type { Db } from "../db/adapter";
import type { Bus } from "../events";
import { SESSION_COOKIE, SESSION_TTL_MS, deleteSession, signTicket } from "../auth/sessions";
import { GameError } from "../errors";
import { ChangePasswordInput, ForgotInput, LoginInput, RegisterInput, ResetInput, SetEmailInput, accountInfo, changePassword, forgot, login, register, resetPassword, setEmail } from "../services/account";
import { createMailer, type Mailer } from "../services/mail";
import { AmbitionInput, ambitionProgress, setAmbition } from "../services/ambition";
import { CreateCharacterInput, createCharacter } from "../services/character";
import { getCouncil, setPolicy, standForChair, voteForChair } from "../services/council";
import { TransferInput, getCharacter, runAction } from "../services/game";
import { recentLedger } from "../services/ledger";
import { BlockInput, ReportInput, listBlocks, report, setBlock } from "../services/social";
import { publicProfile } from "../services/profile";
import { SettingsInput, getSettings, updateSettings } from "../services/settings";
import { DmSendInput, FriendInput, FriendRespondInput, dmInbox, dmThread, friendState, listFriends, removeFriend, requestFriend, respondFriend, sendDm } from "../services/friends";
import { PinRemoveInput, PinSetInput, pinStatus, removePin, requirePin, sessionCount, setPin, signOutOthers } from "../services/security";
import { PublicReportInput, ReportReviewInput, listPublicReports, reviewPublicReport, submitPublicReport } from "../services/publicReports";
import { AdCreateInput, AdIdInput, AdReviewInput, cancelAd, createAd, liveAds, myAds, pendingAds, reviewAd } from "../services/adCampaigns";
import { listNeighbours } from "../services/neighbours";
import { clientIp, csrfGuard, rateLimit, requireAdmin, requireUser, securityHeaders, sessionLoader } from "./middleware";
import type { World } from "../realtime/world";
import { ActivityInput, doActivity } from "../services/activities";
import {
  BuyFurnitureInput,
  LifePathInput,
  MoveFurnitureInput,
  OnboardingInput,
  PlaceFurnitureInput,
  PropertyInput,
  RemoveFurnitureInput,
  SetHomeInput,
  StreamInput,
  UseFurnitureInput,
  acquireProperty,
  buyFurniture,
  currentFurniture,
  listProperties,
  moveFurniture,
  placeFurniture,
  removeFurniture,
  setLifePath,
  setResidence,
  stream,
  submitOnboarding,
  useFurniture,
} from "../services/home";
import {
  BoardInput,
  BookFlightInput,
  BuyJetInput,
  CancelInput,
  ChopperInput,
  FlyJetInput,
  QuoteInput,
  RideInput,
  boardFlight,
  bookFlight,
  buyJet,
  cancelFlight,
  chopperQuote,
  flightBoard,
  flyChopper,
  flyJet,
  helipadAt,
  quoteRide,
  startRide,
} from "../services/travel";
import {
  BILLING_OFF_MESSAGE,
  CheckoutInput,
  FlutterwaveProvider,
  billingConfigDTO,
  cancelOrder,
  confirmOrder,
  createCheckout,
  listOrders,
  webhookHashOk,
  type PaymentProvider,
} from "../services/billing";
import { ACTIVITIES, LIFE_PATHS, QUESTIONS } from "@phlife/shared";
import { randomUUID } from "node:crypto";
import { BankTransferInput, bankTransfer, lookupRecipient, transferHistory } from "../services/bank";
import { CreateShareInput, createShare, listShares, resolveShare, revokeShare } from "../services/share";
import {
  ApplyInput,
  COMPANY_FEE,
  CompanyInput,
  CompanyShiftInput,
  CvInput,
  DecideInput,
  VacancyInput,
  apply,
  closeVacancy,
  companyShift,
  decide,
  getCv,
  listVacancies,
  myApplications,
  myCompanies,
  publishVacancy,
  registerCompany,
  saveCv,
  withdraw,
} from "../services/jobs";
import { FinishRunInput, cityboyBoard, finishRun, startRun } from "../services/cityboy";
import { AcceptInput, ApplyTaskInput, CreateTaskInput, ReviewTaskInput, SubmitTaskInput, TASK_CATEGORIES, TASK_RULES, TaskIdInput, acceptApplicant, applyToTask, cancelTask, createTask, leaveTask, myTasks, reviewTask, submitTask, taskBoard, withdrawApplication } from "../services/tasks";
import { ClientBatch, RangeInput, activity, audit, auditLog, billing as billingStats, business, economy, features as featureStats, health, ingestClient, overview, systemStatus, toRange, track } from "../services/analytics";

/** The slice of the realtime world HTTP services need. */
export type WorldApi = Pick<World, "presence" | "near" | "atVenue" | "startJourney" | "journeyView" | "skipJourney" | "refreshHome" | "isAtHome">;

const NO_WORLD: WorldApi = {
  presence: () => null,
  near: () => false,
  atVenue: () => false,
  startJourney: () => undefined,
  journeyView: () => null,
  skipJourney: async () => undefined,
  refreshHome: async () => undefined,
  isAtHome: () => false,
};

export interface AppDeps {
  db: Db;
  config: Config;
  bus: Bus;
  onlineCount?: () => number;
  /** Rooms and player counts, for the admin health view. */
  roomSummary?: () => { id: string; players: number }[];
  world?: WorldApi;
  /** Payment provider (defaults to Flutterwave's API; tests inject a mock). */
  payments?: PaymentProvider;
  /** Account email (password reset). Defaults to MAIL_PROVIDER from the environment (off when unset). */
  mailer?: Mailer;
}

type Handler = (req: Request, res: Response) => Promise<unknown>;
const h = (fn: Handler) => (req: Request, res: Response, next: NextFunction) => {
  fn(req, res).catch(next);
};

function parse<S extends z.ZodTypeAny>(schema: S, body: unknown): z.infer<S> {
  const r = schema.safeParse(body ?? {});
  if (!r.success) {
    const first = r.error.issues[0];
    throw new GameError("bad_input", first ? `${first.path.join(".") || "input"}: ${first.message}` : "Invalid input.");
  }
  return r.data;
}

/** When this server process started (shown in the admin console). */
const STARTED_AT = Date.now();

export function createApp({ db, config, bus, onlineCount, roomSummary, world = NO_WORLD, payments, mailer }: AppDeps) {
  const mail: Mailer = mailer ?? createMailer(process.env, config.nodeEnv);
  // Prove the provider accepts our login once at start-up (nothing is sent); the console shows the result.
  // Render accepting the settings says nothing about whether the credentials work.
  const mailCheck: { state: "unchecked" | "ok" | "failed"; code?: string; at?: string } = { state: "unchecked" };
  if (mail.enabled && mail.verify)
    void mail.verify().then((r) => {
      Object.assign(mailCheck, r.ok ? { state: "ok" } : { state: "failed", code: r.code }, { at: new Date().toISOString() });
      if (r.ok) console.log("[mail] provider accepted the SMTP login; password-reset email is on.");
      else console.warn(`[mail] provider rejected the SMTP login (${r.code}); reset emails will fail until the settings are fixed.`);
    });
  const app = express();
  const provider: PaymentProvider = payments ?? new FlutterwaveProvider(config.billing);
  app.disable("x-powered-by");
  app.set("trust proxy", config.trustProxy); // default "loopback" (local Next.js proxy); TRUST_PROXY on hosts
  app.use(securityHeaders);
  app.use(express.json({ limit: "16kb" }));
  app.use(csrfGuard(config));
  app.use(sessionLoader(db));
  // Notifications created while handling a request are pushed once the response has gone out.
  app.use((_req, res, next) => {
    const users = new Set<string>();
    res.on("finish", () => {
      for (const userId of users) bus.emit("notices", { userId });
    });
    noticeScope.run(users, next);
  });

  const loose = config.nodeEnv === "test";
  const authLimit = rateLimit({ name: "auth", windowMs: 10 * 60_000, max: loose ? 10_000 : 20, key: clientIp });
  const actionLimit = rateLimit({ name: "act", windowMs: 60_000, max: loose ? 10_000 : 90, key: (req) => req.user?.id ?? clientIp(req) });

  const setSessionCookie = (res: Response, token: string) =>
    res.cookie(SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: config.secureCookies,
      path: "/",
      maxAge: SESSION_TTL_MS,
    });

  // ---- Public ----
  app.get(
    "/api/health",
    h(async (_req, res) => {
      await db.query("SELECT 1");
      res.json({ ok: true, db: db.kind, time: new Date().toISOString() });
    }),
  );

  app.get("/api/config", (_req, res) => {
    res.json({ features: config.features, paymentsEnabled: config.billing.enabled, billing: billingConfigDTO(config.billing, config.appEnv) });
  });

  app.get("/api/world/online", (_req, res) => {
    res.json({ online: onlineCount?.() ?? 0 });
  });

  // ---- Auth ----
  // New accounts: public username + private email + password. Sign in with the username or the email.
  const recoveryLimit = rateLimit({ name: "recovery", windowMs: 60 * 60_000, max: loose ? 10_000 : 6, key: clientIp });
  app.post(
    "/api/auth/register",
    authLimit,
    h(async (req, res) => {
      const input = parse(RegisterInput, req.body);
      const { userId, token } = await register(db, input);
      setSessionCookie(res, token);
      void track(db, "session.register", userId);
      res.status(201).json({ user: { id: userId, username: input.username }, hasCharacter: false });
    }),
  );

  app.post(
    "/api/auth/login",
    authLimit,
    h(async (req, res) => {
      const out = await login(db, parse(LoginInput, req.body));
      setSessionCookie(res, out.token);
      void track(db, "session.login", out.userId);
      const [c] = await db.query("SELECT 1 FROM characters WHERE user_id = $1", [out.userId]);
      res.json({ user: { id: out.userId, username: out.username }, hasCharacter: Boolean(c) });
    }),
  );

  app.post(
    "/api/auth/logout",
    h(async (req, res) => {
      if (req.sessionToken) await deleteSession(db, req.sessionToken);
      res.clearCookie(SESSION_COOKIE, { path: "/", httpOnly: true, sameSite: "lax", secure: config.secureCookies });
      res.json({ ok: true });
    }),
  );

  app.get(
    "/api/auth/me",
    h(async (req, res) => {
      if (!req.user) return res.json({ user: null, hasCharacter: false });
      const [c] = await db.query("SELECT 1 FROM characters WHERE user_id = $1", [req.user.id]);
      res.json({ user: req.user, hasCharacter: Boolean(c) });
    }),
  );

  // Whether email recovery is available on this server (no secrets; safe to show).
  app.get("/api/auth/recovery", (_req, res) => res.json({ available: mail.enabled, reason: mail.enabled ? null : (mail.reason ?? null) }));
  app.post(
    "/api/auth/forgot",
    recoveryLimit,
    h(async (req, res) => {
      const input = parse(ForgotInput, req.body);
      if (!mail.enabled) return res.status(202).json({ ok: false, available: false, message: mail.reason ?? "Password recovery isn't available yet." });
      // Answer first, then look the account up: the reply takes the same time whether or not it exists.
      res.status(202).json({ ok: true, available: true, message: "If an account matches, we've sent a reset link to its email. It works for 30 minutes." });
      void forgot(db, mail, config.publicBaseUrl, input).catch(() => console.warn("[mail] password reset request failed before sending"));
    }),
  );
  app.post(
    "/api/auth/reset",
    recoveryLimit,
    h(async (req, res) => {
      const out = await resetPassword(db, parse(ResetInput, req.body));
      setSessionCookie(res, out.token);
      const [c] = await db.query("SELECT 1 FROM characters WHERE user_id = $1", [out.userId]);
      res.json({ user: { id: out.userId, username: out.username }, hasCharacter: Boolean(c) });
    }),
  );

  // Recovery codes (accounts without an email): one-time use, sets a new password, signs out other devices.
  app.post(
    "/api/auth/recover-with-code",
    recoveryLimit,
    h(async (req, res) => {
      const out = await recoverWithCode(db, parse(RecoverWithCodeInput, req.body));
      setSessionCookie(res, out.token);
      const [c] = await db.query("SELECT 1 FROM characters WHERE user_id = $1", [out.userId]);
      res.json({ user: { id: out.userId, username: out.username }, hasCharacter: Boolean(c), codesLeft: out.codesLeft });
    }),
  );

  // ---- Your account (private) ----
  app.get("/api/account", requireUser, h(async (req, res) => res.json({ account: await accountInfo(db, req.user!.id), recovery: mail.enabled })));
  app.post(
    "/api/account/password",
    requireUser,
    authLimit,
    h(async (req, res) => {
      const out = await changePassword(db, req.user!.id, parse(ChangePasswordInput, req.body));
      setSessionCookie(res, out.token);
      res.json({ ok: true, message: "Password changed. Other devices have been signed out." });
    }),
  );
  app.post("/api/account/email", requireUser, authLimit, h(async (req, res) => res.json({ account: await setEmail(db, req.user!.id, parse(SetEmailInput, req.body)) })));

  // ---- Character & actions ----
  app.post(
    "/api/character",
    requireUser,
    actionLimit,
    h(async (req, res) => {
      const input = parse(CreateCharacterInput, req.body);
      await db.tx((q) => createCharacter(q, req.user!.id, input));
      res.status(201).json({ character: await getCharacter(db, req.user!.id) });
    }),
  );

  app.get(
    "/api/character",
    requireUser,
    h(async (req, res) => {
      const character = await getCharacter(db, req.user!.id);
      if (!character) throw new GameError("no_character", "Create a character first.", 404);
      res.json({ character });
    }),
  );

  app.post(
    "/api/actions/:action",
    requireUser,
    actionLimit,
    h(async (req, res) => {
      const out = await runAction(db, req.user!.id, String(req.params.action), req.body);
      if (out.lookChanged) {
        bus.emit("look", { userId: req.user!.id, name: out.character.name, appearance: out.character.appearance, outfit: out.character.outfit });
      }
      res.json({ character: out.character, message: out.message });
    }),
  );

  app.get(
    "/api/ledger",
    requireUser,
    h(async (req, res) => {
      const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
      res.json({ entries: await recentLedger(db, req.user!.id, limit) });
    }),
  );

  app.post(
    "/api/transfer",
    requireUser,
    actionLimit,
    h(async (req, res) => {
      if (!config.features.transfers) throw new GameError("disabled", "Transfers are switched off.", 403);
      const { pin, ...input } = parse(TransferInput, req.body);
      await requirePin(db, req.user!.id, pin);
      const out = await bankTransfer(db, req.user!.id, { ...input, requestId: randomUUID() });
      res.json({ message: `Sent ₦${input.amount.toLocaleString("en-NG")} to ${out.receipt.counterparty}.`, receipt: out.receipt, character: await getCharacter(db, req.user!.id) });
    }),
  );

  // ---- Council ----
  const councilOn = (_req: Request, _res: Response, next: NextFunction) =>
    config.features.council ? next() : next(new GameError("disabled", "The council is switched off.", 403));

  app.get("/api/council", requireUser, councilOn, h(async (req, res) => res.json({ council: await db.tx((q) => getCouncil(q, req.user!.id)) })));
  app.post(
    "/api/council/stand",
    requireUser,
    councilOn,
    actionLimit,
    h(async (req, res) => {
      const { slogan } = parse(z.object({ slogan: z.string().max(200) }).strict(), req.body);
      await db.tx((q) => standForChair(q, req.user!.id, slogan));
      res.json({ council: await db.tx((q) => getCouncil(q, req.user!.id)), character: await getCharacter(db, req.user!.id) });
    }),
  );
  app.post(
    "/api/council/vote",
    requireUser,
    councilOn,
    actionLimit,
    h(async (req, res) => {
      const { candidateId } = parse(z.object({ candidateId: z.string().uuid() }).strict(), req.body);
      await db.tx((q) => voteForChair(q, req.user!.id, candidateId));
      res.json({ council: await db.tx((q) => getCouncil(q, req.user!.id)) });
    }),
  );
  app.post(
    "/api/council/policy",
    requireUser,
    councilOn,
    actionLimit,
    h(async (req, res) => {
      const { policyId } = parse(z.object({ policyId: z.enum(["status_quo", "market_relief", "data_subsidy", "yard_overtime"]) }).strict(), req.body);
      await db.tx((q) => setPolicy(q, req.user!.id, policyId));
      res.json({ council: await db.tx((q) => getCouncil(q, req.user!.id)) });
    }),
  );

  // ---- Public profiles (only public fields: never cash, inventory or stats) ----
  app.get(
    "/api/players/:id",
    requireUser,
    h(async (req, res) => {
      const id = String(req.params.id);
      if (!z.string().uuid().safeParse(id).success) throw new GameError("bad_input", "Invalid player id.");
      const [p] = await db.query<Record<string, unknown>>(
        "SELECT user_id, name, appearance, outfit, home, stand_tier, xp_employee, xp_freelance, xp_business, created_at FROM characters WHERE user_id = $1",
        [id],
      );
      if (!p) throw new GameError("not_found", "Player not found.", 404);
      const [blocked] = await db.query("SELECT 1 FROM blocks WHERE user_id = $1 AND blocked_id = $2", [req.user!.id, id]);
      res.json({ player: publicProfile(p), blockedByMe: Boolean(blocked) });
    }),
  );

  // ---- Safety ----
  app.post(
    "/api/social/block",
    requireUser,
    actionLimit,
    h(async (req, res) => {
      const input = parse(BlockInput, req.body);
      await setBlock(db, req.user!.id, input);
      bus.emit("block", { userId: req.user!.id, blockedId: input.userId, on: input.block });
      res.json({ blocks: await listBlocks(db, req.user!.id) });
    }),
  );
  app.get("/api/social/blocks", requireUser, h(async (req, res) => res.json({ blocks: await listBlocks(db, req.user!.id) })));
  app.post(
    "/api/social/report",
    requireUser,
    actionLimit,
    h(async (req, res) => {
      await report(db, req.user!.id, parse(ReportInput, req.body));
      res.json({ ok: true, message: "Thanks. A moderator will review this report." });
    }),
  );


  // ---- Venue activities ----
  app.post(
    "/api/activities/:id",
    requireUser,
    actionLimit,
    h(async (req, res) => {
      const out = await doActivity(db, world, req.user!.id, String(req.params.id), parse(ActivityInput, req.body));
      const act = ACTIVITIES.find((a) => a.id === String(req.params.id));
      void track(db, "activity.done", req.user!.id, { activity: String(req.params.id), venue: act?.venue ?? "" });
      res.json(out);
    }),
  );

  // ---- Onboarding / life path ----
  app.get("/api/onboarding", requireUser, (_req, res) => res.json({ questions: QUESTIONS, paths: LIFE_PATHS }));
  app.post("/api/onboarding", requireUser, actionLimit, h(async (req, res) => res.json(await submitOnboarding(db, req.user!.id, parse(OnboardingInput, req.body)))));
  app.get("/api/ambition", requireUser, h(async (req, res) => res.json(await ambitionProgress(db, req.user!.id))));
  app.post("/api/ambition", requireUser, actionLimit, h(async (req, res) => res.json(await setAmbition(db, req.user!.id, parse(AmbitionInput, req.body)))));
  app.post("/api/lifepath", requireUser, actionLimit, h(async (req, res) => res.json(await setLifePath(db, req.user!.id, parse(LifePathInput, req.body)))));

  // ---- Housing and furniture ----
  app.get("/api/properties", requireUser, h(async (req, res) => res.json({ properties: await listProperties(db, req.user!.id) })));
  app.post("/api/properties/acquire", requireUser, actionLimit, h(async (req, res) => res.json(await acquireProperty(db, world, req.user!.id, parse(PropertyInput, req.body)))));
  app.post("/api/properties/home", requireUser, actionLimit, h(async (req, res) => res.json(await setResidence(db, req.user!.id, parse(SetHomeInput, req.body)))));
  app.get("/api/furniture", requireUser, h(async (req, res) => res.json({ furniture: await currentFurniture(db, req.user!.id) })));
  app.post("/api/furniture/buy", requireUser, actionLimit, h(async (req, res) => res.json(await buyFurniture(db, req.user!.id, parse(BuyFurnitureInput, req.body)))));
  app.post("/api/furniture/place", requireUser, actionLimit, h(async (req, res) => res.json(await placeFurniture(db, world, req.user!.id, parse(PlaceFurnitureInput, req.body)))));
  app.post("/api/furniture/move", requireUser, actionLimit, h(async (req, res) => res.json(await moveFurniture(db, world, req.user!.id, parse(MoveFurnitureInput, req.body)))));
  app.post("/api/furniture/remove", requireUser, actionLimit, h(async (req, res) => res.json(await removeFurniture(db, world, req.user!.id, parse(RemoveFurnitureInput, req.body)))));
  app.post("/api/furniture/use", requireUser, actionLimit, h(async (req, res) => res.json(await useFurniture(db, world, req.user!.id, parse(UseFurnitureInput, req.body)))));
  app.post("/api/creator/stream", requireUser, actionLimit, h(async (req, res) => res.json(await stream(db, world, req.user!.id, parse(StreamInput, req.body)))));

  // ---- Transport ----
  app.post("/api/travel/quote", requireUser, actionLimit, h(async (req, res) => res.json(await quoteRide(db, world, req.user!.id, parse(QuoteInput, req.body)))));
  app.post("/api/travel/ride", requireUser, actionLimit, h(async (req, res) => res.json(await startRide(db, world, req.user!.id, parse(RideInput, req.body)))));
  app.post(
    "/api/travel/skip",
    requireUser,
    actionLimit,
    h(async (req, res) => {
      await world.skipJourney(req.user!.id);
      res.json({ ok: true, character: await getCharacter(db, req.user!.id) });
    }),
  );
  app.get(
    "/api/travel/chopper",
    requireUser,
    h(async (req, res) => {
      const pad = helipadAt(world, req.user!.id);
      const to = String(req.query.to ?? "");
      res.json({ at: pad?.id ?? null, quote: pad && to && to !== pad.id ? chopperQuote(pad.id, to) : null });
    }),
  );
  app.post("/api/travel/chopper", requireUser, actionLimit, h(async (req, res) => res.json(await flyChopper(db, world, req.user!.id, parse(ChopperInput, req.body)))));

  // ---- Flights and jets ----
  app.get("/api/flights", requireUser, h(async (req, res) => res.json(await flightBoard(db, req.user!.id))));
  app.post("/api/flights/book", requireUser, actionLimit, h(async (req, res) => res.json(await bookFlight(db, req.user!.id, parse(BookFlightInput, req.body)))));
  app.post("/api/flights/cancel", requireUser, actionLimit, h(async (req, res) => res.json(await cancelFlight(db, req.user!.id, parse(CancelInput, req.body)))));
  app.post(
    "/api/flights/board",
    requireUser,
    actionLimit,
    h(async (req, res) => res.json({ ...(await boardFlight(db, world, req.user!.id, parse(BoardInput, req.body))), character: await getCharacter(db, req.user!.id) })),
  );
  app.post("/api/jets/buy", requireUser, actionLimit, h(async (req, res) => res.json(await buyJet(db, world, req.user!.id, parse(BuyJetInput, req.body)))));
  app.post("/api/jets/fly", requireUser, actionLimit, h(async (req, res) => res.json(await flyJet(db, world, req.user!.id, parse(FlyJetInput, req.body)))));

  // ---- Wallet top-up (Flutterwave TEST MODE) ----
  const billingLimit = rateLimit({ name: "billing", windowMs: 60_000, max: loose ? 10_000 : 20, key: (req) => req.user?.id ?? clientIp(req) });
  app.get("/api/billing/config", (_req, res) => res.json(billingConfigDTO(config.billing, config.appEnv)));
  app.get("/api/billing/orders", requireUser, h(async (req, res) => res.json({ orders: await listOrders(db, req.user!.id) })));
  app.post(
    "/api/billing/checkout",
    requireUser,
    billingLimit,
    h(async (req, res) => {
      const out = await createCheckout(db, config.billing, provider, req.user!.id, parse(CheckoutInput, req.body));
      res.status(201).json(out);
    }),
  );
  app.post(
    "/api/billing/orders/:id/verify",
    requireUser,
    billingLimit,
    h(async (req, res) => {
      if (!config.billing.enabled) throw new GameError("billing_disabled", BILLING_OFF_MESSAGE, 503);
      const id = String(req.params.id);
      if (!z.string().uuid().safeParse(id).success) throw new GameError("bad_input", "Invalid order id.");
      const [o] = await db.query<{ tx_ref: string; user_id: string }>("SELECT tx_ref, user_id FROM payment_orders WHERE id = $1", [id]);
      if (!o || o.user_id !== req.user!.id) throw new GameError("not_found", "Order not found.", 404);
      const out = await confirmOrder(db, provider, o.tx_ref);
      res.json({ ...out, character: await getCharacter(db, req.user!.id) });
    }),
  );
  // Flutterwave sends the player's browser here after checkout. The query string is only a hint: the order
  // is verified with Flutterwave's API before anything is credited.
  app.get(
    "/api/billing/return",
    billingLimit,
    h(async (req, res) => {
      const back = (q: string) => res.redirect(303, `${config.billing.publicBaseUrl}/play?${q}`);
      const txRef = typeof req.query.tx_ref === "string" ? req.query.tx_ref : "";
      if (!config.billing.enabled || !/^phl_[0-9a-f]{32}$/.test(txRef)) return back("topup=invalid");
      const [o] = await db.query<{ id: string }>("SELECT id FROM payment_orders WHERE tx_ref = $1", [txRef]);
      if (!o) return back("topup=invalid");
      const status = String(req.query.status ?? "");
      if (status === "cancelled") {
        await cancelOrder(db, txRef);
        return back(`topup=${o.id}`);
      }
      const tid = typeof req.query.transaction_id === "string" ? req.query.transaction_id : undefined;
      try {
        await confirmOrder(db, provider, txRef, { transactionId: tid });
      } catch (err) {
        console.warn("[billing] return verification deferred:", err instanceof GameError ? err.code : "error");
      }
      back(`topup=${o.id}`);
    }),
  );
  // Webhook: authenticated by the verif-hash header (constant-time compare), acknowledged at once, then
  // verified against Flutterwave's API like every other path.
  app.post(
    "/api/billing/webhook",
    billingLimit,
    h(async (req, res) => {
      if (!config.billing.enabled || !webhookHashOk(req.get("verif-hash"), config.billing.secretHash)) return res.status(401).json({ ok: false });
      res.status(200).json({ ok: true });
      const data = (req.body as { data?: { id?: unknown; tx_ref?: unknown } } | undefined)?.data;
      const txRef = typeof data?.tx_ref === "string" ? data.tx_ref : "";
      if (!/^phl_[0-9a-f]{32}$/.test(txRef)) return;
      await confirmOrder(db, provider, txRef, { transactionId: data?.id == null ? undefined : String(data.id) }).catch((err) =>
        console.warn("[billing] webhook verification deferred:", err instanceof GameError ? err.code : "error"),
      );
    }),
  );


  // ---- PHLife Bank (fictional, in-game money) ----
  app.get(
    "/api/bank/recipient",
    requireUser,
    actionLimit,
    h(async (req, res) => {
      const name = String(req.query.name ?? "").trim();
      if (name.length < 2 || name.length > 20) throw new GameError("bad_input", "Enter a resident's name.");
      res.json(await lookupRecipient(db, req.user!.id, name));
    }),
  );
  app.post(
    "/api/bank/transfer",
    requireUser,
    actionLimit,
    h(async (req, res) => {
      if (!config.features.transfers) throw new GameError("disabled", "Transfers are switched off.", 403);
      try {
        const { pin, ...input } = parse(BankTransferInput, req.body);
        await requirePin(db, req.user!.id, pin);
        const out = await bankTransfer(db, req.user!.id, input);
        res.json({ ...out, character: await getCharacter(db, req.user!.id) });
      } catch (err) {
        if (err instanceof GameError) void track(db, "bank.transfer_rejected", req.user!.id, { code: err.code });
        throw err;
      }
    }),
  );
  app.get("/api/bank/transfers", requireUser, h(async (req, res) => res.json({ transfers: await transferHistory(db, req.user!.id) })));

  // ---- Location sharing ----
  app.post(
    "/api/share",
    requireUser,
    actionLimit,
    h(async (req, res) => {
      const pr = world.presence(req.user!.id);
      const pos = pr && pr.space === "city" && !pr.journey ? { x: pr.x / 32, z: pr.y / 32 } : null;
      res.status(201).json(await createShare(db, req.user!.id, pos, parse(CreateShareInput, req.body)));
    }),
  );
  app.get("/api/share", requireUser, h(async (req, res) => res.json({ shares: await listShares(db, req.user!.id) })));
  app.post(
    "/api/share/:token/revoke",
    requireUser,
    actionLimit,
    h(async (req, res) => {
      await revokeShare(db, req.user!.id, String(req.params.token));
      res.json({ ok: true });
    }),
  );
  // Public: resolves a link for the preview page (no account details, no tracking).
  app.get(
    "/api/share/:token",
    h(async (req, res) => {
      const s = await resolveShare(db, String(req.params.token));
      if (!s) throw new GameError("not_found", "This link has expired or been revoked.", 404);
      res.set("Cache-Control", "no-store");
      res.json({ share: s });
    }),
  );

  // ---- Companies, vacancies, CVs ----
  app.get("/api/jobs/vacancies", requireUser, h(async (_req, res) => res.json({ vacancies: await listVacancies(db), companyFee: COMPANY_FEE })));
  app.get("/api/jobs/applications", requireUser, h(async (req, res) => res.json({ applications: await myApplications(db, req.user!.id) })));
  app.post("/api/jobs/apply", requireUser, actionLimit, h(async (req, res) => res.json(await apply(db, req.user!.id, parse(ApplyInput, req.body)))));
  app.post(
    "/api/jobs/applications/:id/withdraw",
    requireUser,
    actionLimit,
    h(async (req, res) => {
      const id = String(req.params.id);
      if (!z.string().uuid().safeParse(id).success) throw new GameError("bad_input", "Invalid id.");
      res.json(await withdraw(db, req.user!.id, id));
    }),
  );
  app.post("/api/jobs/shift", requireUser, actionLimit, h(async (req, res) => res.json(await companyShift(db, world, req.user!.id, parse(CompanyShiftInput, req.body)))));
  app.get("/api/cv", requireUser, h(async (req, res) => res.json(await getCv(db, req.user!.id))));
  app.post("/api/cv", requireUser, actionLimit, h(async (req, res) => res.json(await saveCv(db, req.user!.id, parse(CvInput, req.body)))));
  app.get("/api/companies/mine", requireUser, h(async (req, res) => res.json({ companies: await myCompanies(db, req.user!.id), fee: COMPANY_FEE })));
  app.post("/api/companies", requireUser, actionLimit, h(async (req, res) => res.status(201).json(await registerCompany(db, req.user!.id, parse(CompanyInput, req.body)))));
  app.post("/api/companies/vacancies", requireUser, actionLimit, h(async (req, res) => res.status(201).json(await publishVacancy(db, req.user!.id, parse(VacancyInput, req.body)))));
  app.post(
    "/api/companies/vacancies/:id/close",
    requireUser,
    actionLimit,
    h(async (req, res) => {
      const id = String(req.params.id);
      if (!z.string().uuid().safeParse(id).success) throw new GameError("bad_input", "Invalid id.");
      res.json(await closeVacancy(db, req.user!.id, id));
    }),
  );
  app.post("/api/companies/decide", requireUser, actionLimit, h(async (req, res) => res.json(await decide(db, req.user!.id, parse(DecideInput, req.body)))));

  // ---- Community tasks (player-posted paid work; reward held in escrow) ----
  const withChar = async (userId: string, body: object) => ({ ...body, character: await getCharacter(db, userId) });
  app.get("/api/tasks", requireUser, h(async (req, res) => res.json({ tasks: await taskBoard(db, req.user!.id), rules: TASK_RULES, categories: TASK_CATEGORIES })));
  app.get("/api/tasks/mine", requireUser, h(async (req, res) => res.json(await myTasks(db, req.user!.id))));
  app.post("/api/tasks", requireUser, actionLimit, h(async (req, res) => res.status(201).json(await withChar(req.user!.id, await createTask(db, req.user!.id, parse(CreateTaskInput, req.body))))));
  app.post("/api/tasks/cancel", requireUser, actionLimit, h(async (req, res) => res.json(await withChar(req.user!.id, await cancelTask(db, req.user!.id, parse(TaskIdInput, req.body).taskId)))));
  app.post("/api/tasks/apply", requireUser, actionLimit, h(async (req, res) => res.json(await applyToTask(db, req.user!.id, parse(ApplyTaskInput, req.body)))));
  app.post("/api/tasks/withdraw", requireUser, actionLimit, h(async (req, res) => res.json(await withdrawApplication(db, req.user!.id, parse(TaskIdInput, req.body).taskId))));
  app.post("/api/tasks/accept", requireUser, actionLimit, h(async (req, res) => res.json(await acceptApplicant(db, req.user!.id, parse(AcceptInput, req.body)))));
  app.post("/api/tasks/leave", requireUser, actionLimit, h(async (req, res) => res.json(await leaveTask(db, req.user!.id, parse(TaskIdInput, req.body).taskId))));
  app.post("/api/tasks/submit", requireUser, actionLimit, h(async (req, res) => res.json(await submitTask(db, req.user!.id, parse(SubmitTaskInput, req.body)))));
  app.post("/api/tasks/review", requireUser, actionLimit, h(async (req, res) => res.json(await withChar(req.user!.id, await reviewTask(db, req.user!.id, parse(ReviewTaskInput, req.body))))));

  // ---- Cityboy ----
  app.get("/api/cityboy", requireUser, h(async (req, res) => res.json(await cityboyBoard(db, req.user!.id))));
  app.post("/api/cityboy/start", requireUser, actionLimit, h(async (req, res) => res.json(await startRun(db, req.user!.id))));
  app.post("/api/cityboy/finish", requireUser, actionLimit, h(async (req, res) => res.json(await finishRun(db, req.user!.id, parse(FinishRunInput, req.body)))));


  // ---- Settings (privacy is enforced server-side; interface preferences follow the account) ----
  app.get("/api/settings", requireUser, h(async (req, res) => res.json({ settings: await getSettings(db, req.user!.id) })));
  app.post(
    "/api/settings",
    requireUser,
    actionLimit,
    h(async (req, res) => {
      const input = parse(SettingsInput, req.body);
      const settings = await updateSettings(db, req.user!.id, input);
      if (input.visitors) bus.emit("visitors", { ownerId: req.user!.id });
      res.json({ settings });
    }),
  );

  // ---- Security ----
  app.get("/api/security", requireUser, h(async (req, res) => res.json({ pin: await pinStatus(db, req.user!.id), sessions: await sessionCount(db, req.user!.id) })));
  app.post(
    "/api/security/signout-others",
    requireUser,
    authLimit,
    h(async (req, res) => {
      const out = await signOutOthers(db, req.user!.id, req.sessionToken);
      res.json({ ...out, message: out.signedOut ? `Signed out ${out.signedOut} other ${out.signedOut === 1 ? "session" : "sessions"}.` : "No other devices were signed in." });
    }),
  );
  app.post("/api/security/pin", requireUser, authLimit, h(async (req, res) => res.json({ pin: await setPin(db, req.user!.id, parse(PinSetInput, req.body)), message: "Wallet PIN saved. You'll need it to send money." })));
  app.post("/api/security/pin/remove", requireUser, authLimit, h(async (req, res) => res.json({ pin: await removePin(db, req.user!.id, parse(PinRemoveInput, req.body)), message: "Wallet PIN removed." })));

  // ---- Friends & direct messages ----
  const dmLimit = rateLimit({ name: "dm", windowMs: 60_000, max: loose ? 10_000 : 30, key: (req) => req.user?.id ?? clientIp(req) });
  app.get("/api/friends", requireUser, h(async (req, res) => res.json(await listFriends(db, req.user!.id))));
  app.get(
    "/api/friends/state",
    requireUser,
    h(async (req, res) => {
      const id = z.string().uuid().safeParse(req.query.userId);
      if (!id.success) throw new GameError("bad_input", "Unknown player.");
      res.json({ state: await friendState(db, req.user!.id, id.data) });
    }),
  );
  app.post("/api/friends/request", requireUser, actionLimit, h(async (req, res) => res.json(await requestFriend(db, req.user!.id, parse(FriendInput, req.body).userId))));
  app.post("/api/friends/respond", requireUser, actionLimit, h(async (req, res) => res.json(await respondFriend(db, req.user!.id, parse(FriendRespondInput, req.body)))));
  app.post("/api/friends/remove", requireUser, actionLimit, h(async (req, res) => res.json(await removeFriend(db, req.user!.id, parse(FriendInput, req.body).userId))));
  app.get("/api/dm", requireUser, h(async (req, res) => res.json({ threads: await dmInbox(db, req.user!.id) })));
  app.get(
    "/api/dm/thread",
    requireUser,
    h(async (req, res) => {
      const id = z.string().uuid().safeParse(req.query.with);
      if (!id.success) throw new GameError("bad_input", "Unknown player.");
      res.json(await dmThread(db, req.user!.id, id.data));
    }),
  );
  app.get("/api/notifications", requireUser, h(async (req, res) => res.json(await listNotifications(db, req.user!.id))));
  app.post("/api/notifications/read", requireUser, h(async (req, res) => res.json(await markRead(db, req.user!.id, parse(ReadInput, req.body)))));

  app.post(
    "/api/dm",
    requireUser,
    dmLimit,
    h(async (req, res) => {
      const out = await sendDm(db, req.user!.id, parse(DmSendInput, req.body));
      bus.emit("dm", { to: out.message.to, from: out.message.from, fromName: out.message.fromName, text: out.message.text, at: out.message.at, id: out.message.id });
      res.status(201).json(out);
    }),
  );

  // ---- Neighbours (opt-in directory) ----
  app.get("/api/neighbours", requireUser, h(async (req, res) => res.json({ neighbours: await listNeighbours(db, req.user!.id, (id) => world.isAtHome(id)) })));

  // ---- My Ads (in-game billboard campaigns, game money only) ----
  app.get("/api/ads/live", requireUser, h(async (_req, res) => res.json({ ads: await liveAds(db) })));
  app.get("/api/ads/mine", requireUser, h(async (req, res) => res.json({ campaigns: await myAds(db, req.user!.id) })));
  app.post("/api/ads", requireUser, actionLimit, h(async (req, res) => res.status(201).json({ ...(await createAd(db, req.user!.id, parse(AdCreateInput, req.body))), character: await getCharacter(db, req.user!.id) })));
  app.post("/api/ads/cancel", requireUser, actionLimit, h(async (req, res) => res.json({ ...(await cancelAd(db, req.user!.id, parse(AdIdInput, req.body).id)), character: await getCharacter(db, req.user!.id) })));

  // ---- Public problem / security reports (no account needed) ----
  const publicReportLimit = rateLimit({ name: "public_report", windowMs: 10 * 60_000, max: loose ? 10_000 : 8, key: clientIp });
  app.post(
    "/api/public/reports",
    publicReportLimit,
    h(async (req, res) => {
      const out = await submitPublicReport(db, parse(PublicReportInput, req.body), { ip: clientIp(req), secret: config.sessionSecret, userId: req.user?.id });
      res.status(201).json({ reference: out.reference, message: "Thank you. Your report has been received." });
    }),
  );

  // ---- Realtime ticket ----
  app.get(
    "/api/realtime/ticket",
    requireUser,
    h(async (req, res) => {
      res.json({ ticket: signTicket(req.user!.id, config.sessionSecret) });
    }),
  );

  // ---- Analytics: client UI events (allow-listed, idempotent, rate limited) ----
  const eventLimit = rateLimit({ windowMs: 60_000, max: 30, key: (req) => req.user?.id ?? req.ip ?? "anon", name: "events" });
  app.post(
    "/api/analytics/events",
    requireUser,
    eventLimit,
    h(async (req, res) => res.json(await ingestClient(db, req.user!.id, parse(ClientBatch, req.body)))),
  );

  // ---- Admin (read-only analytics; every route checks the role server-side and is audited) ----
  const adminView = (section: string, fn: (req: Request) => Promise<unknown>) =>
    h(async (req, res) => {
      const out = await fn(req);
      await audit(db, req.user!.id, `view:${section}`, { from: req.query.from ?? null, to: req.query.to ?? null });
      res.json(out);
    });
  const range = (req: Request) => toRange(parse(RangeInput, req.query));
  const live = () => ({ online: onlineCount?.() ?? 0, rooms: roomSummary?.() ?? [] });
  app.get("/api/admin/me", requireAdmin, (req, res) => res.json({ user: { username: req.user!.username, role: req.user!.role } }));
  app.get("/api/admin/overview", requireAdmin, adminView("overview", (req) => overview(db, range(req), live().online)));
  app.get("/api/admin/features", requireAdmin, adminView("features", (req) => featureStats(db, range(req))));
  app.get("/api/admin/economy", requireAdmin, adminView("economy", (req) => economy(db, range(req))));
  app.get("/api/admin/billing", requireAdmin, adminView("billing", (req) => billingStats(db, range(req), config.billing.mode, config.billing.enabled)));
  app.get("/api/admin/activity", requireAdmin, adminView("activity", (req) => activity(db, range(req))));
  app.get("/api/admin/business", requireAdmin, adminView("business", (req) => business(db, range(req))));
  app.get("/api/admin/health", requireAdmin, adminView("health", async (req) => ({ ...(await health(db, range(req), live())), system: await systemStatus(db, { appEnv: config.appEnv, startedAt: STARTED_AT, mail: { enabled: mail.enabled, reason: mail.reason, check: mailCheck } }) })));
  app.get(
    "/api/admin/audit",
    requireAdmin,
    adminView("audit", (req) => auditLog(db, Math.max(0, Math.min(1000, Number(req.query.page ?? 0) || 0)))),
  );


  // Public reports and ad review (security reports only for admins with security access).
  app.get("/api/admin/reports", requireAdmin, adminView("reports", (req) => listPublicReports(db, req.user!.id, { status: typeof req.query.status === "string" ? req.query.status : undefined })));
  app.post(
    "/api/admin/reports/review",
    requireAdmin,
    h(async (req, res) => res.json(await reviewPublicReport(db, req.user!.id, parse(ReportReviewInput, req.body)))),
  );
  app.get("/api/admin/ads", requireAdmin, adminView("ads", () => pendingAds(db).then((campaigns) => ({ campaigns }))));
  app.post("/api/admin/ads/review", requireAdmin, h(async (req, res) => res.json(await reviewAd(db, req.user!.id, parse(AdReviewInput, req.body)))));

  app.use("/api", (_req, _res, next) => next(new GameError("not_found", "Not found.", 404)));

  // ---- Errors ----
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof GameError) return res.status(err.status).json({ error: { code: err.code, message: err.message } });
    if (err instanceof SyntaxError || (err as { type?: string })?.type === "entity.parse.failed") {
      return res.status(400).json({ error: { code: "bad_json", message: "Malformed JSON." } });
    }
    if ((err as { type?: string })?.type === "entity.too.large") {
      return res.status(413).json({ error: { code: "too_large", message: "Request too large." } });
    }
    console.error("[http] unhandled error", err);
    void track(db, "api.error", _req.user?.id ?? null, { code: "server_error", route: String(_req.route?.path ?? _req.path).slice(0, 60) });
    res.status(500).json({ error: { code: "server_error", message: "Something went wrong on our side." } });
  });

  return app;
}
