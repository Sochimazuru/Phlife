import { loadConfig, type Config } from "../src/config";
import { openDb, type Db } from "../src/db/adapter";
import { startServer, type RunningServer } from "../src/server";
import type { PaymentProvider } from "../src/services/billing";
import type { Mailer } from "../src/services/mail";

export const TEST_SECRET = "test-secret-0123456789abcdef0123456789abcdef";

/**
 * Tests run on in-memory PGlite by default. TEST_DATABASE_URL points them at a real, disposable PostgreSQL
 * instead (CI, migration rehearsals). It must name a database whose name contains "test", so a production or
 * development database can never be used by accident.
 */
function testDatabaseUrl(): string {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) return "pglite://memory";
  const name = new URL(url).pathname.replace(/^\//, "");
  if (!/test/i.test(name)) throw new Error(`TEST_DATABASE_URL must name a disposable test database (got "${name}").`);
  return url;
}

export function testConfig(overrides: Partial<NodeJS.ProcessEnv> = {}): Config {
  return loadConfig({
    NODE_ENV: "test",
    PORT: "0",
    HOST: "127.0.0.1",
    DATABASE_URL: testDatabaseUrl(),
    SESSION_SECRET: TEST_SECRET,
    ALLOWED_ORIGINS: "http://localhost:3000",
    ...overrides,
  });
}

export async function bootServer(overrides: Partial<NodeJS.ProcessEnv> = {}, db?: Db, opts: { payments?: PaymentProvider; mailer?: Mailer } = {}): Promise<RunningServer> {
  const config = testConfig(overrides);
  return startServer(config, { db: db ?? (await openDb(config.databaseUrl)), payments: opts.payments, mailer: opts.mailer });
}

/** Minimal fetch client with a cookie jar, behaving like a browser on the same origin. */
export class Client {
  cookie = "";
  constructor(private readonly base: string) {}

  async req<T = Record<string, unknown>>(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
    const res = await fetch(this.base + path, {
      method,
      headers: {
        ...(body !== undefined ? { "content-type": "application/json" } : {}),
        ...(this.cookie ? { cookie: this.cookie } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
    });
    const setCookie = res.headers.get("set-cookie");
    if (setCookie) this.cookie = setCookie.split(";")[0]!;
    const json = (await res.json().catch(() => ({}))) as T;
    return { status: res.status, body: json };
  }

  get<T = Record<string, unknown>>(path: string) {
    return this.req<T>("GET", path);
  }
  post<T = Record<string, unknown>>(path: string, body: unknown = {}, headers?: Record<string, string>) {
    return this.req<T>("POST", path, body, headers);
  }
}

let counter = 0;
const letters = (n: number) => {
  let s = "";
  do {
    s = String.fromCharCode(97 + (n % 26)) + s;
    n = Math.floor(n / 26);
  } while (n > 0);
  return s;
};
/** Letters only, so it is valid both as a username and as a character name. */
export const uniqueName = (prefix = "p") => `${prefix}${letters(Math.floor(Math.random() * 26 ** 4))}${letters(counter++)}`;

/** A unique, obviously fake email for test accounts. */
export const mail = () => `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}@example.test`;

export const APPEARANCE = { body: "a", skin: "#5c3a24", hair: "lowcut", hairColor: "#111111" } as const;

/** Register + create a character; returns the client and identifiers. */
export async function newPlayer(base: string, name = uniqueName("Res")) {
  const c = new Client(base);
  const username = uniqueName("u");
  const reg = await c.post("/api/auth/register", { adult: true, username, email: mail(), password: "correct horse battery" });
  if (reg.status !== 201) throw new Error(`register failed: ${JSON.stringify(reg.body)}`);
  const made = await c.post<{ character: { userId: string; name: string } }>("/api/character", { name, appearance: APPEARANCE });
  if (made.status !== 201) throw new Error(`character failed: ${JSON.stringify(made.body)}`);
  return { client: c, username, name, userId: made.body.character.userId };
}
