// Remembers that the city was being opened, so the next visit can tell when the previous attempt never
// finished (the tab crashed, ran out of memory or was killed while loading) and start with lighter graphics.

const KEY = "phlife.worldLoad";
/** An unfinished attempt older than this is ignored (a crash is noticed on the next try, not days later). */
const STALE_MS = 30 * 60_000;

function read(): { at: number; tries: number } | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as { at?: unknown; tries?: unknown };
    return typeof v.at === "number" && typeof v.tries === "number" ? { at: v.at, tries: v.tries } : null;
  } catch {
    return null;
  }
}

/** Call when starting to open the world. Returns how many earlier attempts in a row didn't finish. */
export function beginWorldLoad(): number {
  const prev = read();
  const unfinished = prev && Date.now() - prev.at < STALE_MS ? prev.tries : 0;
  try {
    localStorage.setItem(KEY, JSON.stringify({ at: Date.now(), tries: unfinished + 1 }));
  } catch {
    // Storage blocked: no crash detection, everything else works.
  }
  return unfinished;
}

/** Call once the world is playable, or when the player leaves on purpose. */
export function endWorldLoad() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // ignore
  }
}
