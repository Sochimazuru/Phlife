"use client";

import { CheckCircle2, Info, TriangleAlert, X } from "lucide-react";
import { useGame } from "@/lib/store";

const ICON = { success: CheckCircle2, error: TriangleAlert, info: Info } as const;

export function Toasts() {
  const { toasts, dismiss } = useGame();
  return (
    <div className="toasts" aria-live="polite" aria-atomic="false">
      {toasts.map((t) => {
        const Icon = ICON[t.kind];
        return (
          <div key={t.id} className={`toast ${t.kind}`} role={t.kind === "error" ? "alert" : "status"}>
            <span className="t-ic" aria-hidden="true">
              <Icon size={16} />
            </span>
            <span>{t.text}</span>
            <button onClick={() => dismiss(t.id)} aria-label="Dismiss message">
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
