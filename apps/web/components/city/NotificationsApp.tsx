"use client";

import { useEffect, useState } from "react";
import { BadgeCheck, Banknote, Bell, Briefcase, Gamepad2, MessageCircle, UserPlus, Bus } from "lucide-react";
import { formatNaira, type NotificationDTO, type NotifyCategory } from "@phlife/shared";
import { Panel } from "@/components/Panel";
import { api } from "@/lib/api";

const ICON: Record<NotifyCategory, typeof Bell> = { money: Banknote, social: UserPlus, messages: MessageCircle, jobs: Briefcase, games: Gamepad2, trips: Bus, system: BadgeCheck };
const TONE: Record<NotifyCategory, string> = { money: "#0f766e", social: "#e11d48", messages: "#059669", jobs: "#7c3aed", games: "#ea580c", trips: "#ca8a04", system: "#334155" };

function when(iso: string) {
  const d = new Date(iso);
  const mins = Math.round((Date.now() - d.getTime()) / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const sameDay = d.toDateString() === new Date().toDateString();
  return d.toLocaleString("en-NG", sameDay ? { hour: "numeric", minute: "2-digit", timeZone: "Africa/Lagos" } : { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Africa/Lagos" });
}

/**
 * The notification centre: every genuine event the server recorded (money in, friend requests, messages,
 * paid shifts, Cityboy rewards, arrivals), newest first. Opening one marks it read and takes you there.
 */
export function NotificationsApp({ onClose, onOpen, onUnread, refresh }: { onClose: () => void; onOpen: (link: NonNullable<NotificationDTO["link"]>, name?: string) => void; onUnread: (n: number) => void; refresh: number }) {
  const [items, setItems] = useState<NotificationDTO[] | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    api
      .notifications()
      .then((r) => {
        setItems(r.notifications);
        onUnread(r.unread);
      })
      .catch(() => setError(true));
  }, [refresh, onUnread]);

  const open = async (n: NotificationDTO) => {
    if (!n.read) {
      setItems((list) => list?.map((x) => (x.id === n.id ? { ...x, read: true } : x)) ?? null);
      const r = await api.readNotifications({ ids: [n.id] }).catch(() => null);
      if (r) onUnread(r.unread);
    }
    // A message notification's title is the sender's public name.
    if (n.link) onOpen(n.link, n.kind === "dm" ? n.title : undefined);
  };
  const readAll = async () => {
    const r = await api.readNotifications({ all: true }).catch(() => null);
    if (!r) return;
    setItems((list) => list?.map((x) => ({ ...x, read: true })) ?? null);
    onUnread(r.unread);
  };
  const unread = items?.filter((n) => !n.read).length ?? 0;

  return (
    <Panel title="Notifications" subtitle={unread ? `${unread} new` : "All caught up"} icon={<Bell size={20} />} tone="#b91c1c" onClose={onClose}>
      {unread > 0 && (
        <div className="nt-tools">
          <button type="button" className="link-btn small" onClick={readAll}>
            Mark all as read
          </button>
        </div>
      )}
      {error && <p className="hint">Couldn&apos;t load your notifications. Check your connection.</p>}
      {items === null && !error && (
        <div className="empty" role="status">
          <div className="spinner" />
          Loading…
        </div>
      )}
      {items?.length === 0 && <p className="hint">Nothing yet. Money you receive, friend requests, messages, paid shifts and arrivals show up here.</p>}
      <ul className="list nt-list">
        {items?.map((n) => {
          const Icon = ICON[n.category] ?? Bell;
          return (
            <li key={n.id}>
              <button type="button" className="row nt-row" data-unread={!n.read || undefined} onClick={() => void open(n)} aria-label={`${n.read ? "" : "New: "}${n.title}${n.body ? `. ${n.body}` : ""}. ${when(n.at)}`}>
                <span className="row-ic" style={{ background: TONE[n.category] }} aria-hidden="true">
                  <Icon size={17} />
                </span>
                <span className="row-main">
                  <b>{n.title}</b>
                  {n.body && <small>{n.body}</small>}
                  <small className="nt-when">{when(n.at)}</small>
                </span>
                {n.amount !== null && n.amount !== 0 && (
                  <span className="nt-amount num" data-out={n.amount < 0 || undefined}>
                    {n.amount > 0 ? "+" : "−"}
                    {formatNaira(Math.abs(n.amount))}
                  </span>
                )}
                {!n.read && <span className="nt-dot" aria-hidden="true" />}
              </button>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}
