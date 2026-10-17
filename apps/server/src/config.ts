import { randomBytes } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** Repository root: works from both src/ (tsx) and dist/ (bundled), which sit at the same depth. */
export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");

const PLACEHOLDER_SECRET = "replace-with-a-long-random-string";

/** Where this server runs. Separate from NODE_ENV (which is "production" for any optimised build, staging
 *  included). Defaults to "production" when NODE_ENV=production, otherwise "development". */
export type AppEnv = "development" | "test" | "staging" | "production";

export interface Config {
  nodeEnv: string;
  appEnv: AppEnv;
  /** Public browser origin of the web app (links in emails, payment redirects). */
  publicBaseUrl: string;
  host: string;
  port: number;
  databaseUrl: string;
  sessionSecret: string;
  allowedOrigins: string[];
  secureCookies: boolean;
  /**
   * Express "trust proxy": which proxies' X-Forwarded-For to believe for the client IP (rate limits).
   * Default "loopback" (local Next.js proxy). Behind a hosting platform's proxies set TRUST_PROXY to the
   * number of proxy hops (e.g. 3) or "true" to trust the whole chain (simplest; the first address can then
   * be chosen by the client, so per-IP limits are weaker).
   */
  trustProxy: boolean | number | string;
  features: { transfers: boolean; council: boolean };
  paymentsEnabled: boolean;
  billing: BillingConfig;
}

/** Flutterwave wallet top-ups. TEST MODE ONLY: live keys and live mode are refused. The secret key and
 *  webhook hash live only here (server memory) — never logged, never sent to the browser. */
export interface BillingConfig {
  enabled: boolean;
  /** Why billing is off (safe to show). */
  reason?: string;
  mode: "test";
  currency: "NGN";
  publicKey: string;
  secretKey: string;
  secretHash: string;
  apiBase: string;
  /** Browser origin Flutterwave redirects back to; must be one of ALLOWED_ORIGINS. */
  publicBaseUrl: string;
  timeoutMs: number;
  /** Indicative USD per NGN, for a labelled estimate only. */
  usdRate?: number;
}

export function loadBillingConfig(env: NodeJS.ProcessEnv, allowedOrigins: string[], appEnv: AppEnv = "development"): BillingConfig {
  const off = (reason: string): BillingConfig => ({
    enabled: false,
    reason,
    mode: "test",
    currency: "NGN",
    publicKey: "",
    secretKey: "",
    secretHash: "",
    apiBase: "https://api.flutterwave.com",
    publicBaseUrl: allowedOrigins[0] ?? "http://127.0.0.1:3000",
    timeoutMs: 10_000,
  });
  if (!bool(env.BILLING_ENABLED, false)) return off("Billing is not configured (BILLING_ENABLED is off).");
  // Fail closed: a public production server never offers sandbox checkout, whatever the flags say. Live
  // billing is not implemented at all; it needs a separate, approved launch.
  if (appEnv === "production") return off("Billing refused: test-mode checkout is never offered in production, and live billing is not enabled.");
  const mode = (env.FLW_MODE ?? "").trim().toLowerCase();
  const publicKey = (env.FLW_PUBLIC_KEY ?? "").trim();
  const secretKey = (env.FLW_SECRET_KEY ?? "").trim();
  const secretHash = (env.FLW_SECRET_HASH ?? "").trim();
  const currency = (env.FLW_CURRENCY ?? "NGN").trim().toUpperCase();
  if (mode !== "test") return off("Billing refused: FLW_MODE must be 'test'. Live mode is not supported.");
  if (!publicKey || !secretKey || !secretHash) return off("Billing is not configured (Flutterwave test keys or webhook hash missing).");
  // Flutterwave test keys contain "_TEST" (e.g. FLWPUBK_TEST-…, FLWSECK_TEST-…). Anything else is treated
  // as a live key and refused.
  if (!publicKey.includes("_TEST") || !secretKey.includes("_TEST")) return off("Billing refused: only Flutterwave TEST keys are accepted.");
  if (/replace|placeholder|xxxx/i.test(secretKey)) return off("Billing is not configured (placeholder keys).");
  if (currency !== "NGN") return off("Billing refused: FLW_CURRENCY must be NGN.");
  const publicBaseUrl = (env.PUBLIC_BASE_URL ?? allowedOrigins[0] ?? "").replace(/\/$/, "");
  if (!allowedOrigins.includes(publicBaseUrl)) return off("Billing refused: PUBLIC_BASE_URL must be one of ALLOWED_ORIGINS.");
  // The API base can only be Flutterwave itself or a loopback mock (used by the integration tests).
  const apiBase = (env.FLW_API_BASE ?? "https://api.flutterwave.com").replace(/\/$/, "");
  if (apiBase !== "https://api.flutterwave.com" && !/^http:\/\/127\.0\.0\.1:\d+$/.test(apiBase)) return off("Billing refused: FLW_API_BASE must be https://api.flutterwave.com.");
  const usd = Number(env.BILLING_USD_RATE);
  return {
    enabled: true,
    mode: "test",
    currency: "NGN",
    publicKey,
    secretKey,
    secretHash,
    apiBase,
    publicBaseUrl,
    timeoutMs: Number(env.FLW_TIMEOUT_MS) > 0 ? Number(env.FLW_TIMEOUT_MS) : 10_000,
    usdRate: Number.isFinite(usd) && usd > 0 ? usd : undefined,
  };
}

const bool = (v: string | undefined, def: boolean) => (v === undefined || v === "" ? def : ["1", "true", "yes", "on"].includes(v.toLowerCase()));

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const nodeEnv = env.NODE_ENV ?? "development";
  let sessionSecret = env.SESSION_SECRET ?? "";
  if (!sessionSecret || sessionSecret === PLACEHOLDER_SECRET) {
    if (nodeEnv === "production") throw new Error("SESSION_SECRET must be set to a long random value in production.");
    sessionSecret = randomBytes(32).toString("hex");
    if (nodeEnv !== "test") console.warn("[config] SESSION_SECRET not set; using a random per-process secret (dev only).");
  }
  const webPort = env.WEB_PORT ?? "3000";
  const allowedOrigins = (env.ALLOWED_ORIGINS ?? `http://localhost:${webPort},http://127.0.0.1:${webPort}`)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const appEnvRaw = (env.APP_ENV ?? "").trim().toLowerCase();
  const appEnv: AppEnv = (["development", "test", "staging", "production"] as const).find((e) => e === appEnvRaw) ?? (nodeEnv === "production" ? "production" : nodeEnv === "test" ? "test" : "development");
  const databaseUrl = env.DATABASE_URL || "pglite://data/pglite";
  // Staging must never quietly fall back to the local embedded database.
  if (appEnv === "staging" && databaseUrl.startsWith("pglite://")) {
    throw new Error("APP_ENV=staging needs DATABASE_URL to point at the staging PostgreSQL database (postgres://…), not PGlite.");
  }
  if (appEnv === "production") {
    // A public server keeps its data in managed PostgreSQL, not in an embedded file on one machine's disk.
    if (databaseUrl.startsWith("pglite://") && env.ALLOW_PGLITE_IN_PRODUCTION !== "yes") {
      throw new Error("APP_ENV=production needs DATABASE_URL to point at PostgreSQL (postgres://…). PGlite is for local development.");
    }
    if (!env.ALLOWED_ORIGINS || allowedOrigins.some((o) => /localhost|127\.0\.0\.1/.test(o))) {
      throw new Error("APP_ENV=production needs ALLOWED_ORIGINS set to the public https origin(s) of the web app.");
    }
    if (allowedOrigins.some((o) => o.startsWith("https://")) && env.SECURE_COOKIES === "false") {
      throw new Error("SECURE_COOKIES=false is not allowed for an https production origin.");
    }
  }
  return {
    nodeEnv,
    appEnv,
    publicBaseUrl: (env.PUBLIC_BASE_URL ?? allowedOrigins[0] ?? "http://localhost:3000").replace(/\/$/, ""),
    host: env.HOST ?? "127.0.0.1",
    port: Number(env.PORT ?? 2567),
    databaseUrl,
    sessionSecret,
    allowedOrigins,
    secureCookies: bool(env.SECURE_COOKIES, nodeEnv === "production"),
    trustProxy: parseTrustProxy(env.TRUST_PROXY),
    features: { transfers: bool(env.FEATURE_TRANSFERS, true), council: bool(env.FEATURE_COUNCIL, true) },
    paymentsEnabled: bool(env.PAYMENTS_ENABLED, false),
    billing: loadBillingConfig(env, allowedOrigins, appEnv),
  };
}

function parseTrustProxy(raw: string | undefined): boolean | number | string {
  const v = (raw ?? "").trim();
  if (!v) return "loopback";
  if (v === "true") return true;
  if (v === "false") return false;
  if (/^\d+$/.test(v)) return Number(v);
  return v;
}
