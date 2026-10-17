// Outgoing account email (password reset). No real provider is wired in yet: production needs one chosen
// and configured (see docs/DEPLOYMENT_READINESS.md). Until then recovery shows a clear "not available" state.
//
//   MAIL_PROVIDER unset      → disabled (the default everywhere)
//   MAIL_PROVIDER=console    → development only: the message is printed to this server's own terminal so a
//                              developer can test the reset flow locally. Refused when NODE_ENV=production.

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
}

export interface Mailer {
  enabled: boolean;
  /** Why mail is off (safe to show). */
  reason?: string;
  send(m: MailMessage): Promise<void>;
}

export function createMailer(env: NodeJS.ProcessEnv, nodeEnv: string): Mailer {
  const provider = (env.MAIL_PROVIDER ?? "").trim().toLowerCase();
  if (!provider) return { enabled: false, reason: "Password recovery by email isn't set up on this server yet. For help with your account, email support@phlife.app.", send: async () => undefined };
  if (provider === "console") {
    if (nodeEnv === "production") return { enabled: false, reason: "Password recovery by email isn't set up on this server yet. For help with your account, email support@phlife.app.", send: async () => undefined };
    return {
      enabled: true,
      async send(m) {
        // Local development aid only (explicit opt-in). Never enabled in production.
        console.log(`[mail:console] to=${m.to} subject="${m.subject}"\n${m.text}`);
      },
    };
  }
  return { enabled: false, reason: "Password recovery by email isn't set up on this server yet. For help with your account, email support@phlife.app.", send: async () => undefined };
}

/** A capture mailer for tests. */
export function memoryMailer(): Mailer & { sent: MailMessage[] } {
  const sent: MailMessage[] = [];
  return { enabled: true, sent, send: async (m) => void sent.push(m) };
}
