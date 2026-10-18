// Outgoing account email (password reset).
//
//   MAIL_PROVIDER unset      → disabled (the default everywhere): recovery shows a clear "not available" state.
//   MAIL_PROVIDER=console    → development only: the message is printed to this server's own terminal so a
//                              developer can test the reset flow locally. Refused when NODE_ENV=production.
//   MAIL_PROVIDER=smtp       → a real mailbox over SMTP with TLS (for example Zoho Mail: smtppro.zoho.eu,
//                              port 465). Settings come from server environment variables only:
//                              SMTP_HOST, SMTP_PORT (465 = TLS from the start, 587 = STARTTLS, required),
//                              SMTP_USER, SMTP_PASS (an app-specific password, from the host's secret store) and
//                              MAIL_FROM (e.g. "PHLife <noreply@phlife.app>"). Incomplete settings switch mail
//                              off with a reason; nothing here ever logs an address, a link or a credential.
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
}

const OFF_REASON = "Password recovery by email isn't set up on this server yet. For help with your account, email support@phlife.app.";
const off = (): Mailer => ({ enabled: false, reason: OFF_REASON, send: async () => undefined });

export function createMailer(env: NodeJS.ProcessEnv, nodeEnv: string): Mailer {
  const provider = (env.MAIL_PROVIDER ?? "").trim().toLowerCase();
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

/** SMTP over TLS only (implicit on 465, required STARTTLS otherwise); certificates are always verified. */
function smtpMailer(env: NodeJS.ProcessEnv): Mailer {
  const host = (env.SMTP_HOST ?? "").trim();
  const port = Number(env.SMTP_PORT ?? 465);
  const user = (env.SMTP_USER ?? "").trim();
  const pass = env.SMTP_PASS ?? "";
  const from = (env.MAIL_FROM ?? "").trim();
  const missing = [!host && "SMTP_HOST", !user && "SMTP_USER", !pass && "SMTP_PASS", !from && "MAIL_FROM", !(Number.isInteger(port) && port > 0) && "SMTP_PORT"].filter(Boolean);
  if (missing.length) {
    console.warn(`[mail] MAIL_PROVIDER=smtp but ${missing.join(", ")} ${missing.length > 1 ? "are" : "is"} missing; outgoing email is off.`);
    return off();
  }
  const transport = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    requireTLS: port !== 465,
    auth: { user, pass },
    tls: { rejectUnauthorized: true, minVersion: "TLSv1.2" },
    connectionTimeout: 15_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });
  return {
    enabled: true,
    async send(m) {
      await transport.sendMail({ from, to: m.to, subject: m.subject, text: m.text, ...(m.html ? { html: m.html } : {}) });
    },
  };
}

/** A capture mailer for tests. */
export function memoryMailer(): Mailer & { sent: MailMessage[] } {
  const sent: MailMessage[] = [];
  return { enabled: true, sent, send: async (m) => void sent.push(m) };
}
