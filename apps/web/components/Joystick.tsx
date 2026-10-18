"use client";

// On-screen movement joystick (touch screens): a fixed ring at the lower left with a thumb that follows the
// drag. Direction comes from the drag vector; speed grows with distance from the centre (a dead zone stops
// drift). Pointer capture keeps it working when the finger leaves the ring; release or cancel stops at once.
// The thumb moves with a transform written directly to the element, so no React render per pointer move.
import { useEffect, useRef } from "react";

// Thumb travel for the 112 px ring (the ring was 128 px with 52 px of travel; same feel, smaller footprint).
export const STICK = { radius: 44, deadZone: 0.18, minSpeed: 0.35 } as const;

/** Drag offset (px) → normalised stick value, or null inside the dead zone. Exported for tests. */
export function stickValue(dx: number, dy: number, radius: number = STICK.radius): { x: number; y: number; speed: number } | null {
  const d = Math.hypot(dx, dy);
  const r = Math.min(1, d / radius);
  if (r < STICK.deadZone) return null;
  const speed = STICK.minSpeed + (1 - STICK.minSpeed) * ((r - STICK.deadZone) / (1 - STICK.deadZone));
  return { x: dx / d, y: -dy / d, speed: Math.min(1, speed) };
}

export function Joystick({ onChange, label = "Move" }: { onChange: (v: { x: number; y: number; speed: number } | null) => void; label?: string }) {
  const base = useRef<HTMLDivElement>(null);
  const thumb = useRef<HTMLSpanElement>(null);
  const active = useRef<number | null>(null);
  const cb = useRef(onChange);
  cb.current = onChange;
  useEffect(() => () => cb.current(null), []);

  const move = (cx: number, cy: number) => {
    const el = base.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    let dx = cx - (r.left + r.width / 2);
    let dy = cy - (r.top + r.height / 2);
    const d = Math.hypot(dx, dy);
    if (d > STICK.radius) {
      dx = (dx / d) * STICK.radius;
      dy = (dy / d) * STICK.radius;
    }
    if (thumb.current) thumb.current.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
    cb.current(stickValue(dx, dy));
  };
  const end = () => {
    active.current = null;
    if (thumb.current) thumb.current.style.transform = "translate3d(0, 0, 0)";
    base.current?.removeAttribute("data-active");
    cb.current(null);
  };

  return (
    <div
      ref={base}
      className="joystick"
      role="application"
      aria-label={`${label}: drag the thumb in the direction you want to walk`}
      data-testid="joystick"
      onPointerDown={(e) => {
        if (active.current !== null) return;
        e.preventDefault();
        e.stopPropagation();
        active.current = e.pointerId;
        e.currentTarget.setPointerCapture(e.pointerId);
        e.currentTarget.setAttribute("data-active", "");
        move(e.clientX, e.clientY);
      }}
      onPointerMove={(e) => {
        if (e.pointerId !== active.current) return;
        e.preventDefault();
        move(e.clientX, e.clientY);
      }}
      onPointerUp={(e) => e.pointerId === active.current && end()}
      onPointerCancel={(e) => e.pointerId === active.current && end()}
      onLostPointerCapture={(e) => e.pointerId === active.current && end()}
      onContextMenu={(e) => e.preventDefault()}
    >
      <span ref={thumb} className="joystick-thumb" />
    </div>
  );
}
