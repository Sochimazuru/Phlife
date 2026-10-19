// Outgoing account email (password reset).
//
//   MAIL_PROVIDER unset      → disabled (the default everywhere): recovery shows a clear "not available" state.
//   MAIL_PROVIDER=console    → development only: the message is printed to this server's own terminal so a
//                              developer can test the reset flow locally. Refused when NODE_ENV=production.
//   MAIL_PROVIDER=smtp       → a real provider over SMTP with TLS (Resend: smtp.resend.com, port 465, user
//                              "resend", password = the API key; Zoho: smtppro.zoho.eu). Settings come from
//                              server environment variables only: SMTP_HOST, SMTP_PORT (465 or 2465 = TLS from
//                              the start, others = STARTTLS, required; Render's free instances block 25, 465
//                              and 587, so use 2465 there), SMTP_USER, SMTP_PASS (from the host's secret
//                              store), MAIL_FROM (e.g. "PHLife <noreply@mail.phlife.app>") and optionally
//                              MAIL_REPLY_TO (e.g. support@phlife.app). If MAIL_PROVIDER is unset but SMTP_HOST
//                              is, SMTP is meant: it's used (and the inference logged). Incomplete settings
//                              switch mail off with a reason; nothing here ever logs an address, a link or a
//                              credential.
import nodemailer from "nodemailer";

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

export interface Mailer {
  enabled: boolean;
  /** Why mail is off (safe to show). */
  reason?: string;
  send(m: MailMessage): Promise<void>;
  /** Log in to the provider without sending anything (true = accepted). Absent for mailers with no provider. */
  verify?(): Promise<{ ok: true } | { ok: false; code: string }>;
}

/** "Name <a@b.c>" or "a@b.c": one address, no line breaks (header injection), a domain with a dot. */
export function validSender(v: string): boolean {
  if (/[\r\n]/.test(v)) return false;
  const addr = /<([^<>]+)>\s*$/.exec(v)?.[1] ?? v;
  return /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[a-z]{2,}$/i.test(addr.trim());
}

/** A provider error as a short code safe to log (SMTP reply code or Node error code; never the message). */
export function mailErrorCode(err: unknown): string {
  const e = err as { responseCode?: unknown; code?: unknown } | null;
  return String(e?.responseCode ?? e?.code ?? "error").replace(/[^A-Za-z0-9_]/g, "").slice(0, 24) || "error";
}

const OFF_REASON = "Password recovery by email isn't set up on this server yet. For help with your account, email support@phlife.app.";
const off = (): Mailer => ({ enabled: false, reason: OFF_REASON, send: async () => undefined });

export function createMailer(env: NodeJS.ProcessEnv, nodeEnv: string): Mailer {
  let provider = (env.MAIL_PROVIDER ?? "").trim().toLowerCase();
  if (!provider && (env.SMTP_HOST ?? "").trim()) {
    console.log("[mail] MAIL_PROVIDER is not set but SMTP_HOST is: using SMTP.");
    provider = "smtp";
  }
  if (!provider) return off();
  if (provider === "console") {
    if (nodeEnv === "production") return off();
    return {
      enabled: true,
      async send(m) {
        // Local development aid only (explicit opt-in). Never enabled in production.
        console.log(`[mail:console] to=${m.to} subject="${m.subject}"\n${m.text}`);
      },
    };
  }
  if (provider === "smtp") return smtpMailer(env);
  console.warn("[mail] unknown MAIL_PROVIDER; outgoing email is off.");
  return off();
}

/** Ports where the connection is TLS from the first byte (465, and the alternative 2465 some providers offer). */
const IMPLICIT_TLS = [465, 2465];

/** SMTP over TLS only (implicit on 465/2465, required STARTTLS otherwise); certificates are always verified. */
function smtpMailer(env: NodeJS.ProcessEnv): Mailer {
  const host = (env.SMTP_HOST ?? "").trim();
  const port = Number(env.SMTP_PORT ?? 465);
  const user = (env.SMTP_USER ?? "").trim();
  const pass = env.SMTP_PASS ?? "";
  const from = (env.MAIL_FROM ?? "").trim();
  const replyTo = (env.MAIL_REPLY_TO ?? "").trim();
  const missing = [!host && "SMTP_HOST", !user && "SMTP_USER", !pass && "SMTP_PASS", !from && "MAIL_FROM", !(Number.isInteger(port) && port > 0) && "SMTP_PORT"].filter(Boolean);
  if (missing.length) {
    console.warn(`[mail] SMTP is selected but ${missing.join(", ")} ${missing.length > 1 ? "are" : "is"} missing; outgoing email is off.`);
    return off();
  }
  const bad = [!validSender(from) && "MAIL_FROM", replyTo && !validSender(replyTo) && "MAIL_REPLY_TO"].filter(Boolean);
  if (bad.length) {
    console.warn(`[mail] ${bad.join(" and ")} ${bad.length > 1 ? "aren't" : "isn't"} a single valid address ("Name <a@b.c>" or "a@b.c"); outgoing email is off.`);
    return off();
  }
  const transport = nodemailer.createTransport({
    host,
    port,
    secure: IMPLICIT_TLS.includes(port),
    requireTLS: !IMPLICIT_TLS.includes(port),
    auth: { user, pass },
    tls: { rejectUnauthorized: true, minVersion: "TLSv1.2" },
    connectionTimeout: 15_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });
  return {
    enabled: true,
    async send(m) {
      await transport.sendMail({ from, to: m.to, subject: m.subject, text: m.text, ...(m.html ? { html: m.html } : {}), ...(replyTo ? { replyTo } : {}) });
    },
    async verify() {
      try {
        await transport.verify();
        return { ok: true as const };
      } catch (err) {
        return { ok: false as const, code: mailErrorCode(err) };
      }
    },
  };
}

/** A capture mailer for tests. */
export function memoryMailer(): Mailer & { sent: MailMessage[] } {
  const sent: MailMessage[] = [];
  return { enabled: true, sent, send: async (m) => void sent.push(m) };
}
