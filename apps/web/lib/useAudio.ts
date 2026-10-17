"use client";

import { useSyncExternalStore } from "react";
import { audio, DEFAULT_PREFS, type AudioPrefs } from "./audio";

/** Current audio preferences (re-renders only when they change; audio itself never goes through React). */
export function useAudioPrefs(): AudioPrefs {
  return useSyncExternalStore(
    (fn) => audio.subscribe(fn),
    () => audio.prefs,
    () => DEFAULT_PREFS,
  );
}
