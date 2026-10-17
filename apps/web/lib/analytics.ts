// Client usage events (allow-listed on the server: see apps/server/src/services/analytics.ts). Batched,
// best effort, never blocking the UI; nothing the player typed is ever sent — only event names and a few
// enumerated properties. Each event carries a random id so retries after a reconnect don't double count.
type Props = Record<string, string | number>;
interface Ev {
  id: string;
  name: string;
  props: Props;
}

const rid = () => {
  const b = new Uint8Array(12);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(36).padStart(2, "0")).join("").slice(0, 20);
};

let sessionId: string | null = null;
const queue: Ev[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
let listening = false;

function flush(useBeacon = false) {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  if (!queue.length || !sessionId) return;
  const events = queue.splice(0, 25);
  const body = JSON.stringify({ sessionId, events });
  try {
    if (useBeacon && navigator.sendBeacon) {
      navigator.sendBeacon("/api/analytics/events", new Blob([body], { type: "application/json" }));
    } else {
      void fetch("/api/analytics/events", { method: "POST", headers: { "content-type": "application/json" }, body, keepalive: true }).catch(() => undefined);
    }
  } catch {
    /* analytics are optional */
  }
  if (queue.length) schedule();
}

function schedule() {
  if (!timer) timer = setTimeout(() => flush(), 8000);
}

/** Record a UI event. Safe to call anywhere (no-ops during server rendering). */
export function trackUi(name: string, props: Props = {}) {
  if (typeof window === "undefined") return;
  sessionId ??= rid();
  if (!listening) {
    listening = true;
    document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && flush(true));
    window.addEventListener("pagehide", () => flush(true));
  }
  queue.push({ id: rid(), name, props });
  if (queue.length >= 20) flush();
  else schedule();
}
