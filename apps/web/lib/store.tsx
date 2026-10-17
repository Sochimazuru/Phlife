"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { CharacterDTO } from "@phlife/shared";
import { ApiError, api } from "./api";
import { audio } from "./audio";

export interface Toast {
  id: number;
  kind: "success" | "error" | "info";
  text: string;
}

interface GameState {
  character: CharacterDTO | null;
  setCharacter: (c: CharacterDTO) => void;
  /** Server time minus local time. */
  serverOffsetMs: number;
  busy: string | null;
  toasts: Toast[];
  toast: (kind: Toast["kind"], text: string) => void;
  dismiss: (id: number) => void;
  /** Run a server action; returns true on success. All validation happens on the server. */
  act: (name: string, body?: Record<string, unknown>, busyKey?: string) => Promise<boolean>;
  run: <T>(busyKey: string, fn: () => Promise<T>) => Promise<T | null>;
}

const Ctx = createContext<GameState | null>(null);

export function GameProvider({ initial, children }: { initial: CharacterDTO; children: ReactNode }) {
  const [character, setCharacterState] = useState<CharacterDTO>(initial);
  const [serverOffsetMs, setOffset] = useState(() => Date.parse(initial.serverNow) - Date.now());
  const [busy, setBusy] = useState<string | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const toast = useCallback(
    (kind: Toast["kind"], text: string) => {
      // A quiet generic cue; skipped automatically when a specific one (purchase, reward…) just played.
      audio.play(kind === "error" ? "error" : kind === "success" ? "success" : "notify", { generic: kind !== "error" });
      const id = nextId.current++;
      setToasts((t) => [...t.slice(-3), { id, kind, text }]);
      setTimeout(() => dismiss(id), kind === "error" ? 6000 : 4000);
    },
    [dismiss],
  );
  const lastCash = useRef(initial.cash);
  const setCharacter = useCallback((c: CharacterDTO) => {
    // Money moved: spending sounds like paying, earning like coins. (Server-confirmed balances only.)
    if (c.cash < lastCash.current) audio.play("purchase");
    else if (c.cash > lastCash.current) audio.play("coins");
    lastCash.current = c.cash;
    setCharacterState(c);
    setOffset(Date.parse(c.serverNow) - Date.now());
  }, []);

  const run = useCallback(
    async <T,>(busyKey: string, fn: () => Promise<T>): Promise<T | null> => {
      setBusy(busyKey);
      try {
        return await fn();
      } catch (err) {
        toast("error", err instanceof ApiError ? err.message : "Something went wrong.");
        if (err instanceof ApiError && err.status === 401) window.location.href = "/";
        return null;
      } finally {
        setBusy(null);
      }
    },
    [toast],
  );

  const act = useCallback(
    async (name: string, body: Record<string, unknown> = {}, busyKey = name) => {
      const res = await run(busyKey, () => api.action(name, body));
      if (!res) return false;
      setCharacter(res.character);
      if (res.message) toast("success", res.message);
      return true;
    },
    [run, setCharacter, toast],
  );

  const value = useMemo(
    () => ({ character, setCharacter, serverOffsetMs, busy, toasts, toast, dismiss, act, run }),
    [character, setCharacter, serverOffsetMs, busy, toasts, toast, dismiss, act, run],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useGame(): GameState & { character: CharacterDTO } {
  const ctx = useContext(Ctx);
  if (!ctx || !ctx.character) throw new Error("useGame must be used inside GameProvider");
  return ctx as GameState & { character: CharacterDTO };
}

/** Re-render every `ms` so cooldown timers stay fresh. */
export function useNow(ms = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useInterval(() => setNow(Date.now()), ms);
  return now;
}

function useInterval(fn: () => void, ms: number) {
  const saved = useRef(fn);
  saved.current = fn;
  useEffect(() => {
    const id = setInterval(() => saved.current(), ms);
    return () => clearInterval(id);
  }, [ms]);
}
