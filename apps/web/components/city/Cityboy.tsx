"use client";

import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { ChevronLeft, Pause, Play } from "lucide-react";
import { CHUNK, course, formatNaira, hits, speedAt, type Coin, type Obstacle } from "@phlife/shared";
import { Panel, PhoneScreen } from "@/components/Panel";
import { api } from "@/lib/api";
import { useGame } from "@/lib/store";
import { trackUi } from "@/lib/analytics";

// Cityboy: an original three-lane runner along a Port Harcourt-style street. The course comes from a seed the
// server issues; the server re-derives what a run could have reached and caps the reward. Everything is drawn
// on one 2D canvas with a simple perspective projection; the game loop never re-renders React (the HUD is
// written straight to DOM nodes). Genre conventions only — no third-party characters, art, names or layouts.

const LANE_W = 2.4;
const JUMP_V = 8.2;
const GRAVITY = 25;
const SLIDE_S = 0.8;
const VIEW = 95; // metres drawn ahead
const GEN_AHEAD = 240;
const CAM_BACK = 7.5; // camera distance behind the runner (m)
const NEAR = 2.5; // near clip: on-screen sizes stay bounded (huge shapes are slow on software GPUs)

type Phase = "title" | "starting" | "running" | "paused" | "over";
interface Result {
  score: number;
  distance: number;
  coins: number;
  reward: number;
  best: number;
  clamped: boolean;
  practice: boolean;
}
interface Fx {
  kind: "dust" | "spark";
  x: number;
  y: number;
  z: number;
  t: number;
}
interface Sim {
  seed: number;
  t: number;
  dist: number;
  lane: number;
  laneX: number;
  y: number;
  vy: number;
  slide: number;
  coins: number;
  obstacles: Obstacle[];
  coinList: (Coin & { taken?: boolean })[];
  generated: number;
  crashed: boolean;
  crashT: number;
  fx: Fx[];
}

const newSim = (seed: number): Sim => ({ seed, t: 0, dist: 0, lane: 1, laneX: 1, y: 0, vy: 0, slide: 0, coins: 0, obstacles: [], coinList: [], generated: 0, crashed: false, crashT: 0, fx: [] });

/** Extend the course ahead of the runner and drop what's behind (deterministic per seed, so chunks line up). */
function extend(s: Sim) {
  if (s.generated - s.dist > GEN_AHEAD) return;
  const until = s.generated + CHUNK * 4;
  const c = course(s.seed, until);
  s.obstacles = c.obstacles.filter((o) => o.z > s.dist - 5);
  const taken = new Set(s.coinList.filter((k) => k.taken).map((k) => `${k.z}:${k.lane}`));
  s.coinList = c.coins.filter((k) => k.z > s.dist - 5).map((k) => ({ ...k, taken: taken.has(`${k.z}:${k.lane}`) }));
  s.generated = until;
}

function step(s: Sim, dt: number) {
  const prev = s.dist;
  s.t += dt;
  s.dist += speedAt(s.t) * dt;
  s.laneX += Math.sign(s.lane - s.laneX) * Math.min(Math.abs(s.lane - s.laneX), dt * 9);
  if (s.y > 0 || s.vy > 0) {
    s.vy -= GRAVITY * dt;
    s.y = Math.max(0, s.y + s.vy * dt);
    if (s.y === 0) {
      s.vy = 0;
      s.fx.push({ kind: "dust", x: (s.laneX - 1) * LANE_W, y: 0, z: s.dist + 0.5, t: 0 });
    }
  }
  s.slide = Math.max(0, s.slide - dt);
  const lane = Math.round(s.laneX);
  for (const o of s.obstacles) {
    if (o.z > prev && o.z <= s.dist && hits({ lane, y: s.y, sliding: s.slide > 0 }, o)) {
      s.crashed = true;
      s.dist = o.z - 0.5;
    }
  }
  for (const k of s.coinList)
    if (!k.taken && k.z > prev && k.z <= s.dist && k.lane === lane && s.y < 1.6) {
      k.taken = true;
      s.coins++;
      s.fx.push({ kind: "spark", x: (k.lane - 1) * LANE_W, y: 1, z: k.z, t: 0 });
    }
  for (const f of s.fx) f.t += dt;
  if (s.fx.length) s.fx = s.fx.filter((f) => f.t < 0.45);
  if (s.obstacles.length && s.obstacles[0]!.z < s.dist - 5) s.obstacles = s.obstacles.filter((o) => o.z > s.dist - 5);
  extend(s);
}

// ---------------------------------------------------------------- drawing

const FACADES = [
  ["#f3d9b1", "#d9b98c"],
  ["#c9d6f2", "#a9b8dc"],
  ["#fbe7a1", "#e2c97a"],
  ["#c6ebd2", "#a3d1b4"],
  ["#f6c6c0", "#dda39c"],
  ["#e5e7eb", "#c9ccd2"],
  ["#fed7aa", "#eab78a"],
] as const;
const BANDS = ["#0f766e", "#b91c1c", "#1d4ed8", "#a16207", "#7c3aed", "#15803d"];

let slowLabel: HTMLCanvasElement | null = null;
/** "SLOW" rendered once and drawn scaled (no per-frame text layout). */
function signLabel(): HTMLCanvasElement {
  if (slowLabel) return slowLabel;
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 48;
  const g = c.getContext("2d")!;
  g.fillStyle = "#fff";
  g.font = "800 34px system-ui, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText("SLOW", 64, 25);
  slowLabel = c;
  return c;
}

let skyline: HTMLCanvasElement | null = null;
/** Distant skyline silhouette (towers, a mast, palms), drawn once and scrolled slowly for parallax. */
function skylineStrip(): HTMLCanvasElement {
  if (skyline) return skyline;
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 80;
  const g = c.getContext("2d")!;
  let seed = 7;
  const r = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
  g.fillStyle = "rgba(37, 64, 92, 0.55)";
  for (let x = 0; x < 512; ) {
    const w = 14 + r() * 26;
    const h = 18 + r() * 50;
    g.fillRect(x, 80 - h, w, h);
    if (r() < 0.2) g.fillRect(x + w / 2 - 1, 80 - h - 14, 2, 14); // mast
    x += w + 2 + r() * 8;
  }
  g.fillStyle = "rgba(31, 78, 60, 0.6)";
  for (let x = 6; x < 512; x += 30 + r() * 40) {
    g.fillRect(x, 52, 2, 28);
    g.beginPath();
    g.ellipse(x + 1, 52, 9, 4, 0, 0, Math.PI * 2);
    g.fill();
  }
  skyline = c;
  return c;
}

type Proj = (x: number, y: number, z: number) => { x: number; y: number; k: number };

function draw(ctx: CanvasRenderingContext2D, s: Sim, w: number, h: number, low: boolean, calm: boolean, phase: Phase) {
  const horizon = h * 0.36;
  const camH = 4.2;
  const f = Math.min(h * 1.05, w * 1.6);
  const camX = (s.laneX - 1) * LANE_W * 0.75; // follow the runner across lanes, with a little lag
  const visible = (z: number) => z - s.dist + CAM_BACK >= NEAR;
  const proj: Proj = (x, y, z) => {
    const dz = Math.max(NEAR, z - s.dist + CAM_BACK);
    const k = f / dz;
    return { x: w / 2 + (x - camX) * k, y: horizon + (camH - y) * k, k };
  };
  const shake = s.crashed && !calm ? Math.max(0, 0.25 - s.crashT) * 18 : 0;
  ctx.save();
  if (shake) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);

  // Sky: warm evening gradient, sun, distant skyline.
  const sky = ctx.createLinearGradient(0, 0, 0, horizon);
  sky.addColorStop(0, "#3b82c4");
  sky.addColorStop(0.65, "#f6b98a");
  sky.addColorStop(1, "#fde7c4");
  ctx.fillStyle = sky;
  ctx.fillRect(-10, -10, w + 20, horizon + 11);
  ctx.fillStyle = "rgba(255, 236, 190, 0.9)";
  ctx.beginPath();
  ctx.arc(w * 0.72, horizon - h * 0.07, h * 0.05, 0, Math.PI * 2);
  ctx.fill();
  const sk = skylineStrip();
  const sw = w * 1.6;
  const off = -((s.dist * 0.6) % sw);
  for (let i = 0; i < 3; i++) ctx.drawImage(sk, off + i * sw - w * 0.3, horizon - sw * (80 / 512), sw, sw * (80 / 512));
  ctx.fillStyle = "#7d9b5c";
  ctx.fillRect(-10, horizon, w + 20, h - horizon + 10);

  const quad = (x0: number, x1: number, za: number, zb: number, colour: string) => {
    const a = proj(x0, 0, za);
    const b = proj(x1, 0, za);
    const c = proj(x1, 0, zb);
    const d = proj(x0, 0, zb);
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineTo(c.x, c.y);
    ctx.lineTo(d.x, d.y);
    ctx.fill();
  };
  const half = LANE_W * 1.5 + 0.5;
  const z0 = s.dist - CAM_BACK + NEAR;
  const z1 = s.dist + VIEW;
  quad(-half - 3.2, half + 3.2, z0, z1, "#d6cfc1"); // pavements
  quad(-half, half, z0, z1, "#3b3f46"); // tarmac
  // Kerb stripes (black and white, as PH kerbs are painted) and lane dashes.
  const seg = 3;
  for (let z = Math.floor(s.dist / seg) * seg; z < z1; z += seg) {
    const on = Math.floor(z / seg) % 2 === 0;
    for (const sx of [-1, 1]) quad(sx * half - 0.18, sx * half + 0.18, Math.max(z, z0), z + seg, on ? "#f8fafc" : "#111827");
  }
  for (let z = Math.floor(s.dist / 6) * 6; z < z1; z += 6) for (const lx of [-LANE_W / 2, LANE_W / 2]) quad(lx - 0.07, lx + 0.07, Math.max(z, z0), z + 2.6, "rgba(248,250,252,0.85)");

  const items: { z: number; draw: () => void }[] = [];
  const spacing = low ? 20 : 13;
  for (let z = Math.floor(s.dist / spacing) * spacing + spacing; z < z1; z += spacing) {
    const n = Math.abs(Math.floor(z / spacing));
    for (const side of [-1, 1]) {
      const idx = (n * 3 + (side > 0 ? 5 : 0)) % FACADES.length;
      items.push({
        z: z + 0.2,
        draw: () => {
          const depth = 9;
          const x0 = side * (half + 3.6);
          const x1 = side * (half + 3.6 + depth);
          const ht = 6 + ((n * 7 + (side > 0 ? 3 : 0)) % 10);
          const [front, sideC] = FACADES[idx]!;
          // Street-facing wall as a receding trapezoid, then the building's front face.
          const a = proj(x0, 0, z);
          const b = proj(x0, ht, z);
          const c = proj(x0, ht, z + spacing - 2);
          const d = proj(x0, 0, z + spacing - 2);
          ctx.fillStyle = sideC;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.lineTo(c.x, c.y);
          ctx.lineTo(d.x, d.y);
          ctx.fill();
          const e = proj(x1, ht, z);
          const g = proj(x1, 0, z);
          ctx.fillStyle = front;
          const left = Math.min(a.x, g.x);
          const fw = Math.abs(g.x - a.x);
          const fh = a.y - e.y;
          ctx.fillRect(left, e.y, fw, fh);
          if (!low) {
            ctx.fillStyle = BANDS[(n + (side > 0 ? 2 : 0)) % BANDS.length]!;
            ctx.fillRect(left, a.y - fh * 0.32, fw, fh * 0.07);
            ctx.fillStyle = "rgba(30, 41, 59, 0.42)";
            for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) ctx.fillRect(left + fw * (0.12 + i * 0.3), e.y + fh * (0.12 + j * 0.24), fw * 0.16, fh * 0.12);
          }
        },
      });
    }
    if (n % 2 === 0) {
      const side = n % 4 === 0 ? -1 : 1;
      items.push({
        z: z + 1,
        draw: () => {
          const b = proj(side * (half + 1.6), 0, z + 1);
          const t = proj(side * (half + 1.6), 5.2, z + 1);
          ctx.strokeStyle = "#7c4a24";
          ctx.lineWidth = Math.max(1, 0.25 * b.k);
          ctx.beginPath();
          ctx.moveTo(b.x, b.y);
          ctx.quadraticCurveTo(b.x + side * 0.3 * b.k, (b.y + t.y) / 2, t.x, t.y);
          ctx.stroke();
          ctx.fillStyle = "#2f8f4e";
          for (let i = 0; i < 5; i++) {
            const a = (i / 5) * Math.PI * 2;
            ctx.beginPath();
            ctx.ellipse(t.x + Math.cos(a) * 0.9 * t.k, t.y + Math.sin(a) * 0.25 * t.k, 1.1 * t.k, 0.22 * t.k, a, 0, Math.PI * 2);
            ctx.fill();
          }
        },
      });
    }
    if (n % 5 === 0) {
      items.push({
        z: z + 0.1,
        draw: () => {
          const l = proj(-half - 1.4, 0, z);
          const r = proj(half + 1.4, 0, z);
          const top = proj(0, 7.6, z);
          const deck = proj(0, 8.8, z);
          const pw = Math.max(2, 1.1 * l.k);
          ctx.fillStyle = "#9aa3b0";
          ctx.fillRect(l.x - pw / 2, top.y, pw, l.y - top.y);
          ctx.fillRect(r.x - pw / 2, top.y, pw, r.y - top.y);
          ctx.fillStyle = "#b9c0ca";
          ctx.fillRect(l.x - pw, deck.y, r.x - l.x + pw * 2, top.y - deck.y);
          ctx.fillStyle = "#8b939e";
          ctx.fillRect(l.x - pw, top.y - (top.y - deck.y) * 0.2, r.x - l.x + pw * 2, (top.y - deck.y) * 0.2);
        },
      });
    }
  }
  for (const k of s.coinList) {
    if (k.taken || !visible(k.z) || k.z > z1) continue;
    items.push({
      z: k.z,
      draw: () => {
        const bob = calm ? 0 : Math.sin(s.t * 5 + k.z) * 0.12;
        const p = proj((k.lane - 1) * LANE_W, 1.0 + bob, k.z);
        const r = Math.max(1.5, 0.34 * p.k);
        const spin = calm ? 1 : 0.35 + 0.65 * Math.abs(Math.sin(s.t * 4 + k.z));
        ctx.fillStyle = "#facc15";
        ctx.strokeStyle = "#a16207";
        ctx.lineWidth = Math.max(1, r * 0.18);
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, r * spin, r, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        if (r > 6 && spin > 0.6) {
          ctx.fillStyle = "#a16207";
          ctx.fillRect(p.x - r * 0.08, p.y - r * 0.5, r * 0.16, r);
        }
      },
    });
  }
  for (const o of s.obstacles) {
    if (!visible(o.z) || o.z > z1) continue;
    items.push({ z: o.z, draw: () => drawObstacle(ctx, o, proj) });
  }
  // The runner is depth-sorted with everything else, so things he has just passed are drawn in front of him.
  items.push({ z: s.dist + 0.5, draw: () => drawRunner(ctx, s, proj, calm, phase) });
  // Haze band at the horizon hides pop-in. It is depth-sorted too: only what is far away sits under it, so
  // near buildings that reach down past the horizon line are never washed out by it.
  items.push({
    z: s.dist + VIEW * 0.6,
    draw: () => {
      const fog = ctx.createLinearGradient(0, horizon, 0, horizon + h * 0.08);
      fog.addColorStop(0, "rgba(253, 231, 196, 0.95)");
      fog.addColorStop(1, "rgba(253, 231, 196, 0)");
      ctx.fillStyle = fog;
      ctx.fillRect(-10, horizon, w + 20, h * 0.08);
    },
  });
  items.sort((p, q) => q.z - p.z).forEach((i) => i.draw());

  for (const fx of s.fx) {
    const p = proj(fx.x, fx.y, fx.z);
    const a = 1 - fx.t / 0.45;
    if (fx.kind === "dust") {
      ctx.fillStyle = `rgba(214, 207, 193, ${0.6 * a})`;
      for (const dx of [-0.5, 0.5]) {
        ctx.beginPath();
        ctx.arc(p.x + dx * p.k * (0.4 + fx.t), p.y - 0.1 * p.k, 0.22 * p.k * (1 + fx.t * 2), 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      ctx.strokeStyle = `rgba(254, 240, 138, ${a})`;
      ctx.lineWidth = Math.max(1, 0.06 * p.k);
      const r = 0.3 * p.k * (1 + fx.t * 3);
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(p.x + Math.cos(ang) * r * 0.5, p.y + Math.sin(ang) * r * 0.5);
        ctx.lineTo(p.x + Math.cos(ang) * r, p.y + Math.sin(ang) * r);
        ctx.stroke();
      }
    }
  }

  if (!calm && !low && phase === "running") {
    const v = speedAt(s.t);
    if (v > 18) {
      ctx.strokeStyle = `rgba(255,255,255,${Math.min(0.35, (v - 18) / 30)})`;
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 10; i++) {
        const sx = ((i * 97 + Math.floor(s.dist * 3) * 13) % 100) / 100;
        const x = sx < 0.5 ? sx * w * 0.5 : w - (sx - 0.5) * w * 0.5;
        const y = horizon + (((i * 53) % 100) / 100) * (h - horizon);
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + (x - w / 2) * 0.08, y + (y - horizon) * 0.08);
        ctx.stroke();
      }
    }
  }
  if (s.crashed && s.crashT < 0.3) {
    ctx.fillStyle = `rgba(255,255,255,${0.5 * (1 - s.crashT / 0.3)})`;
    ctx.fillRect(-10, -10, w + 20, h + 20);
  }
  ctx.restore();
}

function drawObstacle(ctx: CanvasRenderingContext2D, o: Obstacle, proj: Proj) {
  const cx = (o.lane - 1) * LANE_W;
  if (o.kind === "barrier") {
    // Low striped road barrier on two legs — jump it.
    const a = proj(cx - 1, 0.25, o.z);
    const b = proj(cx + 1, 0.85, o.z);
    const g = proj(cx, 0, o.z);
    const wd = b.x - a.x;
    ctx.fillStyle = "#4b5563";
    ctx.fillRect(a.x + wd * 0.08, b.y, wd * 0.06, g.y - b.y);
    ctx.fillRect(b.x - wd * 0.14, b.y, wd * 0.06, g.y - b.y);
    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(a.x, b.y, wd, a.y - b.y);
    ctx.fillStyle = "#dc2626";
    for (let i = 0; i < 5; i += 2) ctx.fillRect(a.x + (wd * i) / 5, b.y, wd / 5, a.y - b.y);
  } else if (o.kind === "sign") {
    // Overhead SLOW gantry — slide under it.
    const a = proj(cx - 1.1, 1.2, o.z);
    const b = proj(cx + 1.1, 2.6, o.z);
    const g = proj(cx, 0, o.z);
    const pw = Math.max(1, 0.12 * g.k);
    ctx.fillStyle = "#475569";
    ctx.fillRect(a.x, b.y, pw, g.y - b.y);
    ctx.fillRect(b.x - pw, b.y, pw, g.y - b.y);
    ctx.fillStyle = "#15803d";
    ctx.fillRect(a.x, b.y, b.x - a.x, a.y - b.y);
    ctx.strokeStyle = "#f8fafc";
    ctx.lineWidth = Math.max(1, 0.05 * g.k);
    ctx.strokeRect(a.x + pw, b.y + pw, b.x - a.x - pw * 2, a.y - b.y - pw * 2);
    const lw = (b.x - a.x) * 0.7;
    if (lw > 8) ctx.drawImage(signLabel(), (a.x + b.x) / 2 - lw / 2, (a.y + b.y) / 2 - (lw * 48) / 128 / 2, lw, (lw * 48) / 128);
  } else {
    // Danfo minibus seen from behind — change lane.
    const a = proj(cx - 1.05, 0.3, o.z);
    const b = proj(cx + 1.05, 2.5, o.z);
    const wd = b.x - a.x;
    const ht = a.y - b.y;
    const g = proj(cx, 0, o.z);
    ctx.fillStyle = "rgba(0,0,0,0.25)";
    ctx.beginPath();
    ctx.ellipse(g.x, g.y, wd * 0.6, wd * 0.08, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#111827";
    ctx.fillRect(a.x + wd * 0.06, a.y, wd * 0.18, g.y - a.y);
    ctx.fillRect(b.x - wd * 0.24, a.y, wd * 0.18, g.y - a.y);
    ctx.fillStyle = "#facc15";
    ctx.beginPath();
    ctx.roundRect(a.x, b.y, wd, ht, wd * 0.08);
    ctx.fill();
    ctx.fillStyle = "#111827";
    ctx.fillRect(a.x, b.y + ht * 0.56, wd, ht * 0.07);
    ctx.fillRect(a.x, b.y + ht * 0.71, wd, ht * 0.05);
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(a.x + wd * 0.1, b.y + ht * 0.1, wd * 0.8, ht * 0.32);
    ctx.fillStyle = "rgba(255,255,255,0.18)";
    ctx.fillRect(a.x + wd * 0.12, b.y + ht * 0.12, wd * 0.3, ht * 0.08);
    ctx.fillStyle = "#ef4444";
    ctx.fillRect(a.x + wd * 0.05, b.y + ht * 0.8, wd * 0.12, ht * 0.08);
    ctx.fillRect(b.x - wd * 0.17, b.y + ht * 0.8, wd * 0.12, ht * 0.08);
  }
}

/** The Cityboy himself, seen from behind and running away from the camera: cap, orange jersey, joggers,
 *  white trainers, backpack. Arms and legs swing in opposition; he leans into lane changes. */
function drawRunner(ctx: CanvasRenderingContext2D, s: Sim, proj: Proj, calm: boolean, phase: Phase) {
  const x = (s.laneX - 1) * LANE_W;
  const g = proj(x, 0, s.dist + 0.5);
  const p = proj(x, s.y, s.dist + 0.5);
  const u = p.k; // one metre in pixels at the runner
  const sliding = s.slide > 0;
  const moving = phase === "running" && !s.crashed;
  const cycle = moving && !calm ? s.t * 13 : 0;
  const swing = Math.sin(cycle) * (s.y > 0 ? 0.2 : 1);
  const lean = (s.lane - s.laneX) * 0.12;
  ctx.fillStyle = "rgba(0,0,0,0.28)";
  ctx.beginPath();
  ctx.ellipse(g.x, g.y, 0.42 * u * (1 - Math.min(0.5, s.y / 3)), 0.12 * u, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(lean);
  if (sliding) {
    ctx.fillStyle = "#1f2937";
    ctx.fillRect(-0.28 * u, -0.32 * u, 0.56 * u, 0.24 * u);
    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(-0.3 * u, -0.12 * u, 0.2 * u, 0.1 * u);
    ctx.fillRect(0.1 * u, -0.12 * u, 0.2 * u, 0.1 * u);
    ctx.fillStyle = "#ea580c";
    ctx.beginPath();
    ctx.roundRect(-0.3 * u, -0.78 * u, 0.6 * u, 0.48 * u, 0.1 * u);
    ctx.fill();
    ctx.fillStyle = "#334155";
    ctx.fillRect(-0.2 * u, -0.74 * u, 0.4 * u, 0.3 * u);
    ctx.fillStyle = "#5b3a24";
    ctx.beginPath();
    ctx.arc(0, -0.9 * u, 0.16 * u, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#0f766e";
    ctx.beginPath();
    ctx.arc(0, -0.95 * u, 0.165 * u, Math.PI, 0);
    ctx.fill();
    ctx.restore();
    return;
  }
  const legH = 0.82 * u;
  for (const [side, ph] of [
    [-1, swing],
    [1, -swing],
  ] as const) {
    const lx = side * 0.12 * u;
    const lift = Math.max(0, ph) * 0.18 * u;
    ctx.fillStyle = "#1f2937";
    ctx.fillRect(lx - 0.085 * u, -legH, 0.17 * u, legH - lift);
    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(lx - 0.1 * u, -0.1 * u - lift, 0.2 * u, 0.1 * u);
    ctx.fillStyle = "#ea580c";
    ctx.fillRect(lx - 0.1 * u, -0.04 * u - lift, 0.2 * u, 0.03 * u);
  }
  for (const [side, ph] of [
    [-1, -swing],
    [1, swing],
  ] as const) {
    ctx.fillStyle = "#5b3a24";
    ctx.save();
    ctx.translate(side * 0.33 * u, -1.5 * u);
    ctx.rotate(ph * 0.5);
    ctx.fillRect(-0.06 * u, 0, 0.12 * u, 0.55 * u);
    ctx.restore();
  }
  ctx.fillStyle = "#ea580c";
  ctx.beginPath();
  ctx.roundRect(-0.3 * u, -1.58 * u, 0.6 * u, 0.8 * u, 0.1 * u);
  ctx.fill();
  ctx.fillStyle = "#334155";
  ctx.beginPath();
  ctx.roundRect(-0.2 * u, -1.5 * u, 0.4 * u, 0.48 * u, 0.06 * u);
  ctx.fill();
  ctx.fillStyle = "#facc15";
  ctx.fillRect(-0.16 * u, -1.36 * u, 0.32 * u, 0.04 * u);
  ctx.fillStyle = "#5b3a24";
  ctx.beginPath();
  ctx.arc(0, -1.78 * u, 0.17 * u, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#0f766e";
  ctx.beginPath();
  ctx.arc(0, -1.83 * u, 0.175 * u, Math.PI, 0);
  ctx.fill();
  ctx.fillRect(-0.12 * u, -1.8 * u, 0.24 * u, 0.06 * u);
  ctx.restore();
}

// ---------------------------------------------------------------- component

const readPref = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const writePref = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* private mode: preferences just don't stick */
  }
};
const prefersCalm = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;

/** A run in progress survives leaving the app (it comes back paused). Module scope, this tab only. */
let parked: { sim: Sim; runId: string | null } | null = null;

type Board = { best: number; top: { name: string; best: number }[]; rules: { perCoin: number; per100m: number; maxPerRun: number; maxPerDay: number } };

/** The Cityboy phone game. */
export function CityboyApp({ onClose }: { onClose: () => void }) {
  const phone = useContext(PhoneScreen);
  const { setCharacter, toast } = useGame();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [resumed] = useState(() => {
    const p = parked;
    parked = null;
    return p;
  });
  const sim = useRef<Sim | null>(resumed?.sim ?? null);
  const runId = useRef<string | null>(resumed?.runId ?? null);
  const [phase, setPhaseState] = useState<Phase>(resumed ? "paused" : "title");
  const phaseRef = useRef<Phase>(phase);
  const distEl = useRef<HTMLSpanElement>(null);
  const coinEl = useRef<HTMLSpanElement>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [board, setBoard] = useState<Board | null>(null);
  const [low, setLow] = useState(() => readPref("phlife.cityboy.quality") === "low");
  const [tutorial, setTutorial] = useState(() => readPref("phlife.cityboy.tutorial") !== "done");
  const calm = useRef(prefersCalm());
  const setPhase = useCallback((p: Phase) => {
    phaseRef.current = p;
    setPhaseState(p);
  }, []);

  const loadBoard = useCallback(() => api.cityboy().then(setBoard).catch(() => undefined), []);
  useEffect(() => {
    trackUi("cityboy.open");
  }, []);
  useEffect(() => {
    void loadBoard();
  }, [loadBoard]);

  const finish = useCallback(async () => {
    const s = sim.current;
    if (!s) return;
    setPhase("over");
    const distance = Math.floor(s.dist);
    const id = runId.current;
    runId.current = null;
    const practice = (): Result => ({ score: distance + s.coins * 10, distance, coins: s.coins, reward: 0, best: board?.best ?? 0, clamped: false, practice: true });
    if (!id) return setResult(practice());
    try {
      const r = await api.cityboyFinish(id, distance, s.coins);
      setCharacter(r.character);
      setResult({ ...r.result, practice: false });
      void loadBoard();
    } catch (e) {
      toast("error", e instanceof Error ? e.message : "Couldn't save the run.");
      setResult(practice());
    }
  }, [board, loadBoard, setCharacter, setPhase, toast]);

  const start = useCallback(async () => {
    if (tutorial) {
      writePref("phlife.cityboy.tutorial", "done");
      setTutorial(false);
    }
    setPhase("starting");
    setResult(null);
    let seed = Math.floor(Math.random() * 2 ** 31);
    try {
      const r = await api.cityboyStart();
      runId.current = r.runId;
      seed = r.seed;
    } catch (e) {
      runId.current = null;
      toast("info", `${e instanceof Error ? e.message : "Offline"} — practice run, no reward.`);
    }
    const s = newSim(seed);
    extend(s);
    sim.current = s;
    setPhase("running");
    canvas.current?.focus();
  }, [setPhase, toast, tutorial]);

  const act = useCallback((a: "left" | "right" | "jump" | "slide") => {
    const s = sim.current;
    if (!s || phaseRef.current !== "running") return;
    if (a === "left") s.lane = Math.max(0, s.lane - 1);
    if (a === "right") s.lane = Math.min(2, s.lane + 1);
    if (a === "jump" && s.y === 0) {
      s.vy = JUMP_V;
      s.y = 0.001;
      s.slide = 0;
    }
    if (a === "slide") {
      s.slide = SLIDE_S;
      if (s.y > 0) s.vy = Math.min(s.vy, -12); // drop fast
    }
  }, []);
  const togglePause = useCallback(() => {
    if (phaseRef.current === "running") setPhase("paused");
    else if (phaseRef.current === "paused") setPhase("running");
  }, [setPhase]);

  // Keyboard: while a run is on, game keys belong to the game (not the phone or the city behind it).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const p = phaseRef.current;
      if (p !== "running" && p !== "paused") return;
      const map: Record<string, "left" | "right" | "jump" | "slide"> = { ArrowLeft: "left", a: "left", A: "left", ArrowRight: "right", d: "right", D: "right", ArrowUp: "jump", w: "jump", W: "jump", " ": "jump", ArrowDown: "slide", s: "slide", S: "slide" };
      if (e.key === "Escape" || e.key === "p" || e.key === "P") togglePause();
      else if (map[e.key]) act(map[e.key]!);
      else return;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [act, togglePause]);

  // Hidden tab or window → pause. Leaving the app mid-run parks the run; reopening resumes from the pause card.
  useEffect(() => {
    const onHide = () => phaseRef.current === "running" && setPhase("paused");
    const onVis = () => document.hidden && onHide();
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("blur", onHide);
    const simRef = sim;
    const idRef = runId;
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("blur", onHide);
      const p = phaseRef.current;
      const s = simRef.current;
      if ((p === "running" || p === "paused") && s && !s.crashed) parked = { sim: s, runId: idRef.current };
    };
  }, [setPhase]);

  // Swipe / tap on the canvas (pointer events cover touch, pen and mouse).
  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    let sx = 0;
    let sy = 0;
    let down = false;
    const onDown = (e: PointerEvent) => {
      down = true;
      sx = e.clientX;
      sy = e.clientY;
    };
    const onUp = (e: PointerEvent) => {
      if (!down) return;
      down = false;
      const dx = e.clientX - sx;
      const dy = e.clientY - sy;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 18) {
        const r = el.getBoundingClientRect();
        const fx = (e.clientX - r.left) / r.width;
        act(fx < 0.33 ? "left" : fx > 0.67 ? "right" : "jump");
      } else if (Math.abs(dx) > Math.abs(dy)) act(dx < 0 ? "left" : "right");
      else act(dy < 0 ? "jump" : "slide");
    };
    const onCancel = () => (down = false);
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointercancel", onCancel);
    return () => {
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onCancel);
    };
  }, [act]);

  // Loop: fixed 120 Hz simulation, drawn every animation frame. HUD text goes straight to the DOM.
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let acc = 0;
    let shownDist = -1;
    let shownCoins = -1;
    const attract = newSim(1);
    extend(attract);
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const el = canvas.current;
      if (!el) return;
      const dpr = Math.min(window.devicePixelRatio || 1, low ? 1 : 2);
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (!w || !h) return;
      if (el.width !== Math.round(w * dpr) || el.height !== Math.round(h * dpr)) {
        el.width = Math.round(w * dpr);
        el.height = Math.round(h * dpr);
      }
      const ctx = el.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const s = sim.current;
      const p = phaseRef.current;
      if (s && p === "running") {
        acc += dt;
        while (acc >= 1 / 120) {
          step(s, 1 / 120);
          acc -= 1 / 120;
          if (s.crashed) break;
        }
        if (s.crashed) {
          acc = 0;
          void finish();
        }
      } else if (s && p === "over" && s.crashed) s.crashT += dt;
      else if (!s) {
        // Attract mode behind the title card: the street rolls by slowly.
        attract.dist += dt * 6;
        attract.t += dt;
        extend(attract);
      }
      const view = s ?? attract;
      if (s) {
        const d = Math.floor(s.dist);
        if (d !== shownDist && distEl.current) distEl.current.textContent = `${(shownDist = d)} m`;
        if (s.coins !== shownCoins && coinEl.current) coinEl.current.textContent = String((shownCoins = s.coins));
      }
      draw(ctx, view, w, h, low, calm.current, s ? p : "title");
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [finish, low]);

  const r = board?.rules;
  const playing = phase === "running" || phase === "paused";
  const screen = (
    <section className="cb-app" aria-label="Cityboy">
      <header className="cb-top">
        {phone ? (
          <button className="cb-back" onClick={phone.onHome} aria-label="Back to home screen">
            <ChevronLeft size={20} aria-hidden="true" /> Home
          </button>
        ) : (
          <button className="cb-back" onClick={onClose}>
            Close
          </button>
        )}
        <span className="cb-hud">
          {playing && (
            <>
              <span className="cb-pill num" ref={distEl}>
                {Math.floor(sim.current?.dist ?? 0)} m
              </span>
              <span className="cb-pill num">
                <span className="cb-coin" aria-hidden="true" />
                <span ref={coinEl}>{sim.current?.coins ?? 0}</span>
              </span>
            </>
          )}
        </span>
        {playing ? (
          <button className="cb-icon" aria-label={phase === "paused" ? "Resume run" : "Pause run"} onClick={togglePause}>
            {phase === "paused" ? <Play size={18} /> : <Pause size={18} />}
          </button>
        ) : (
          <span className="cb-icon-spacer" />
        )}
      </header>
      <div className="cb-stage">
        <canvas ref={canvas} tabIndex={0} aria-label="Cityboy game. Left and right arrows or swipe to change lane, up or Space to jump, down to slide, P to pause." />
        {phase !== "running" && (
          <div className="cb-overlay" role="dialog" aria-label="Cityboy">
            {phase === "paused" && (
              <div className="cb-card">
                <h3>Paused</h3>
                <p className="num">
                  {Math.floor(sim.current?.dist ?? 0)} m · {sim.current?.coins ?? 0} coins
                </p>
                <button className="cb-btn" onClick={togglePause}>
                  Resume
                </button>
              </div>
            )}
            {phase === "starting" && <p className="cb-get-ready">Get ready…</p>}
            {phase === "title" && (
              <div className="cb-card">
                <p className="cb-logo">
                  CITY<span>BOY</span>
                </p>
                <p className="cb-tag">Run the Garden City. Dodge the danfos.</p>
                {tutorial && <Controls />}
                <button className="cb-btn" onClick={() => void start()}>
                  Start run
                </button>
                {!tutorial && (
                  <button className="cb-link" onClick={() => setTutorial(true)}>
                    How to play
                  </button>
                )}
                {board && <p className="cb-best num">Best {board.best}</p>}
              </div>
            )}
            {phase === "over" && (
              <div className="cb-card">
                <h3>{result ? (result.practice ? "Practice over" : "Run over") : "Crash!"}</h3>
                {result ? (
                  <>
                    <p className="num cb-score">{result.score}</p>
                    <p className="num">
                      {result.distance} m · {result.coins} coins · score {result.score}
                    </p>
                    {!result.practice && <p>{result.reward > 0 ? `+${formatNaira(result.reward)} game money` : "No reward this time (daily cap or short run)"}</p>}
                    {!result.practice && result.score >= result.best && result.score > 0 && <p className="cb-new">New best!</p>}
                    {result.clamped && <p className="cb-hint">Adjusted to what the course allows.</p>}
                  </>
                ) : (
                  <p className="cb-hint">Saving your run…</p>
                )}
                <div className="cb-row">
                  <button className="cb-btn" disabled={!result} onClick={() => void start()}>
                    Run again
                  </button>
                  {phone && (
                    <button className="cb-btn ghost" onClick={phone.onHome}>
                      Home
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
      <footer className={`cb-foot${playing ? " playing" : ""}`}>
        <label>
          <input
            type="checkbox"
            checked={low}
            onChange={(e) => {
              setLow(e.target.checked);
              writePref("phlife.cityboy.quality", e.target.checked ? "low" : "high");
            }}
          />
          Low graphics (game only)
        </label>
        {r && (
          <p>
            {formatNaira(r.perCoin)}/coin + {formatNaira(r.per100m)}/100 m · max {formatNaira(r.maxPerRun)} a run, {formatNaira(r.maxPerDay)} a day. Game money only.
          </p>
        )}
        {board && board.top.length > 0 && (
          <ol className="cb-board">
            {board.top.slice(0, 5).map((t, i) => (
              <li key={`${t.name}-${i}`}>
                <span>
                  {i + 1}. {t.name}
                </span>
                <span className="num">{t.best}</span>
              </li>
            ))}
          </ol>
        )}
      </footer>
    </section>
  );
  // Inside the phone the game takes the whole screen; elsewhere it sits in a normal panel.
  return phone ? (
    screen
  ) : (
    <Panel title="Cityboy" onClose={onClose}>
      {screen}
    </Panel>
  );
}

function Controls() {
  return (
    <ul className="cb-controls">
      <li>
        <kbd>←</kbd> <kbd>→</kbd> or swipe · change lane
      </li>
      <li>
        <kbd>↑</kbd> / <kbd>Space</kbd> or swipe up · jump barriers
      </li>
      <li>
        <kbd>↓</kbd> or swipe down · slide under SLOW signs
      </li>
      <li>Danfos block the lane — get out of the way</li>
    </ul>
  );
}
