"use client";

import { ArrowDownLeft, ArrowUpRight, BriefcaseBusiness, Gift, House, Plane, Repeat, ShoppingBag, Wallet } from "lucide-react";
import { formatNaira, type LedgerEntryDTO } from "@phlife/shared";

const ICON: Record<LedgerEntryDTO["group"], typeof Wallet> = {
  earned: BriefcaseBusiness,
  spent: ShoppingBag,
  transfer: Repeat,
  reward: Gift,
  topup: Wallet,
  home: House,
  travel: Plane,
  other: Wallet,
};

const dayKey = (iso: string) => new Date(iso).toLocaleDateString("en-NG", { year: "numeric", month: "2-digit", day: "2-digit" });

function dayLabel(iso: string, now = new Date()) {
  const d = new Date(iso);
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  if (d.toDateString() === now.toDateString()) return "Today";
  if (d.toDateString() === y.toDateString()) return "Yesterday";
  return d.toLocaleDateString("en-NG", { weekday: "short", day: "numeric", month: "short", year: d.getFullYear() === now.getFullYear() ? undefined : "numeric" });
}

/** A wallet statement: grouped by day, money in and out clearly separated, friendly titles only. */
export function Statement({ entries, limit }: { entries: LedgerEntryDTO[] | null; limit?: number }) {
  if (entries === null)
    return (
      <div className="stmt-loading" role="status" aria-label="Loading your statement">
        <span />
        <span />
        <span />
      </div>
    );
  if (entries.length === 0) return <p className="empty">Nothing here yet. Money you earn and spend will show up here.</p>;
  const shown = limit ? entries.slice(0, limit) : entries;
  const groups: { key: string; label: string; items: LedgerEntryDTO[] }[] = [];
  for (const e of shown) {
    const k = dayKey(e.createdAt);
    const g = groups.at(-1);
    if (g && g.key === k) g.items.push(e);
    else groups.push({ key: k, label: dayLabel(e.createdAt), items: [e] });
  }
  return (
    <div className="stmt">
      {groups.map((g) => (
        <section key={g.key} aria-label={g.label}>
          <h4 className="stmt-day">{g.label}</h4>
          <ul className="stmt-list">
            {g.items.map((e) => {
              const In = e.delta > 0;
              const Icon = e.group === "transfer" ? (In ? ArrowDownLeft : ArrowUpRight) : ICON[e.group];
              return (
                <li key={e.id} className={`stmt-row ${In ? "in" : "out"}`}>
                  <span className="stmt-ic" aria-hidden="true">
                    <Icon size={16} />
                  </span>
                  <span className="stmt-main">
                    <b>{e.title}</b>
                    <small>
                      {e.detail ? `${e.detail} · ` : ""}
                      {new Date(e.createdAt).toLocaleTimeString("en-NG", { hour: "numeric", minute: "2-digit" })}
                    </small>
                  </span>
                  <span className="stmt-amt">
                    <span className="sr-only">{In ? "Received" : "Spent"} </span>
                    {In ? "+" : "−"}
                    {formatNaira(Math.abs(e.delta))}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
