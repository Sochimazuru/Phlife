// Outgoing account email: SMTP only with complete TLS settings, a safe template, and a failed send that
// changes nothing the requester can see (same answer, no address or link in the logs) but is counted.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { RunningServer } from "../src/server";
import { resetEmail } from "../src/services/account";
import { createMailer, validSender, type Mailer } from "../src/services/mail";
import { Client, bootServer, newPlayer } from "./helpers";

describe("mailer configuration", () => {
  const full = { MAIL_PROVIDER: "smtp", SMTP_HOST: "smtppro.zoho.eu", SMTP_PORT: "465", SMTP_USER: "noreply@phlife.app", SMTP_PASS: "app-specific", MAIL_FROM: "PHLife <noreply@phlife.app>" };
  it("is off unless a provider is chosen, and console mail never runs in production", () => {
    expect(createMailer({}, "production").enabled).toBe(false);
    expect(createMailer({ MAIL_PROVIDER: "console" }, "production").enabled).toBe(false);
    expect(createMailer({ MAIL_PROVIDER: "carrier-pigeon" }, "production").enabled).toBe(false);
  });
  it("switches SMTP on only with every setting, and names (not shows) what's missing", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(createMailer(full, "production").enabled).toBe(true);
    for (const k of ["SMTP_HOST", "SMTP_USER", "SMTP_PASS", "MAIL_FROM"] as const) {
      const m = createMailer({ ...full, [k]: "" }, "production");
      expect(m.enabled, k).toBe(false);
      expect(m.reason).toMatch(/support@phlife\.app/);
    }
    expect(createMailer({ ...full, SMTP_PORT: "abc" }, "production").enabled).toBe(false);
    expect(warn.mock.calls.flat().join(" ")).not.toContain("app-specific");
    warn.mockRestore();
  });
  it("uses SMTP when its settings are there even if MAIL_PROVIDER isn't (the staging case), and says so", () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const { MAIL_PROVIDER: _, ...noProvider } = full;
    expect(createMailer(noProvider, "production").enabled).toBe(true);
    expect(log.mock.calls.flat().join(" ")).toContain("using SMTP");
    log.mockRestore();
    expect(createMailer({ SMTP_PORT: "465" }, "production").enabled).toBe(false); // a port alone isn't SMTP
  });
  it("accepts a named sender and a reply-to, and refuses header injection or a list", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(validSender("PHLife <noreply@mail.phlife.app>")).toBe(true);
    expect(validSender("noreply@mail.phlife.app")).toBe(true);
    expect(validSender("PHLife <noreply@mail.phlife.app>\r\nBcc: x@evil.test")).toBe(false);
    expect(validSender("a@b.c, d@e.f")).toBe(false);
    expect(validSender("noreply")).toBe(false);
    expect(createMailer({ ...full, MAIL_FROM: "PHLife <noreply@mail.phlife.app>", MAIL_REPLY_TO: "support@phlife.app" }, "production").enabled).toBe(true);
    expect(createMailer({ ...full, MAIL_REPLY_TO: "support at phlife" }, "production").enabled).toBe(false);
    warn.mockRestore();
  });
  it("reports a provider it can't reach as a short code, without sending anything", async () => {
    const m = createMailer({ ...full, SMTP_HOST: "127.0.0.1", SMTP_PORT: "1" }, "production");
    const r = await m.verify!();
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toMatch(/^[A-Za-z0-9_]{1,24}$/);
  });
  it("builds a reset email whose HTML can't be broken by a username", () => {
    const m = resetEmail("a@example.test", `<img src=x onerror=alert(1)>`, "https://phlife.app/reset?token=abc");
    expect(m.text).toContain("https://phlife.app/reset?token=abc");
    expect(m.text).toContain("30 minutes");
    expect(m.html).not.toContain("<img");
    expect(m.html).toContain("&lt;img");
  });
});

describe("a failed send", () => {
  let srv: RunningServer;
  const failing: Mailer = { enabled: true, send: async () => Promise.reject(Object.assign(new Error("535 Authentication failed for noreply@phlife.app"), { responseCode: 535 })) };
  beforeAll(async () => {
    srv = await bootServer({}, undefined, { mailer: failing });
  });
  afterAll(async () => {
    await srv.close();
  });
  it("answers exactly like a missing account, logs only a code, and is counted for the console", async () => {
    const p = await newPlayer(srv.url);
    const logs: string[] = [];
    const warn = vi.spyOn(console, "warn").mockImplementation((...a) => void logs.push(a.join(" ")));
    const known = await new Client(srv.url).post<{ message: string }>("/api/auth/forgot", { identifier: p.username });
    const unknown = await new Client(srv.url).post<{ message: string }>("/api/auth/forgot", { identifier: "nobody_here_at_all" });
    expect(known.status).toBe(202);
    expect(known.body).toEqual(unknown.body);
    await new Promise((r) => setTimeout(r, 200));
    warn.mockRestore();
    expect(logs.join(" ")).toContain("(535)");
    expect(logs.join(" ")).not.toMatch(/token=|@example|phlife\.app|Authentication failed/);
    const [row] = await srv.db.query<{ props: { code: string } }>("SELECT props FROM analytics_events WHERE name = 'mail.failed' AND user_id = $1", [p.userId]);
    expect(row!.props.code).toBe("535");
  });
});
