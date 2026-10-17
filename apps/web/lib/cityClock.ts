// The city's own clock: Port Harcourt time (WAT), which the 3D world also lights itself by.
import { useEffect, useState } from "react";
import { watHour } from "@phlife/shared";

export type DayPhase = "dawn" | "day" | "dusk" | "night";

/** The city's time of day. The 3D world lights itself from the same WAT clock, so this always matches it. */
export function dayPhase(ms: number): DayPhase {
  const h = watHour(ms);
  if (h >= 5 && h < 8) return "dawn";
  if (h >= 8 && h < 17) return "day";
  if (h >= 17 && h < 20) return "dusk";
  return "night";
}

/** "6:12 pm" in Port Harcourt (WAT, UTC+1), whatever the device's own time zone. */
export function phClock(ms: number): string {
  return new Intl.DateTimeFormat("en-NG", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Africa/Lagos" }).format(ms).toLowerCase();
}

/** Re-render once a minute with the current time (null until mounted, so server and client HTML match). */
export function useNow(): number | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);
  return now;
}
