// Generates PHLife's original sound effects and ambience loops as small 16-bit mono WAV files.
//   node scripts/audio/generate-sfx.mjs
// Everything here is synthesised from scratch (sine/triangle partials, envelopes, filtered noise): no samples,
// no third-party audio, so there is nothing to license. Output: apps/web/public/audio/{sfx,ambient}/…
// Re-running is deterministic (seeded noise), so the files only change when this script changes.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = path.join(ROOT, "apps/web/public/audio");
const SR = 44100;

// ---------------------------------------------------------------- primitives
let seed = 0x9e3779b9;
const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296) * 2 - 1; // deterministic white noise
const buf = (sec) => new Float32Array(Math.round(sec * SR));
const env = (t, a, d) => (t < a ? t / a : Math.exp(-(t - a) / d)); // attack then exponential decay
const midi = (n) => 440 * 2 ** ((n - 69) / 12);

/** A soft bell/marimba-like tone: a few decaying partials. */
function tone(out, start, freq, dur, gain = 0.3, { partials = [1, 2.0, 3.01], decay = 0.18, attack = 0.004, shape = "sine" } = {}) {
  const s0 = Math.round(start * SR);
  const n = Math.round(dur * SR);
  for (let i = 0; i < n && s0 + i < out.length; i++) {
    const t = i / SR;
    let v = 0;
    partials.forEach((m, k) => {
      const ph = 2 * Math.PI * freq * m * t;
      const w = shape === "tri" ? (2 / Math.PI) * Math.asin(Math.sin(ph)) : Math.sin(ph);
      v += w * (k === 0 ? 1 : 0.35 / (k + 1)) * env(t, attack, decay / (1 + k * 0.6));
    });
    out[s0 + i] += v * gain;
  }
}

/** Filtered noise burst (one-pole low-pass with a moving cutoff). */
function noise(out, start, dur, gain, { from = 4000, to = 800, attack = 0.002, decay = 0.05 } = {}) {
  const s0 = Math.round(start * SR);
  const n = Math.round(dur * SR);
  let y = 0;
  for (let i = 0; i < n && s0 + i < out.length; i++) {
    const t = i / SR;
    const fc = from + (to - from) * (i / n);
    const a = 1 - Math.exp((-2 * Math.PI * fc) / SR);
    y += a * (rand() - y);
    out[s0 + i] += y * gain * env(t, attack, decay);
  }
}

/** A pitch-dropping sine "thump" (doors, placing things). */
function thump(out, start, f0, f1, dur, gain) {
  const s0 = Math.round(start * SR);
  const n = Math.round(dur * SR);
  let ph = 0;
  for (let i = 0; i < n && s0 + i < out.length; i++) {
    const t = i / SR;
    const f = f1 + (f0 - f1) * Math.exp(-t / 0.03);
    ph += (2 * Math.PI * f) / SR;
    out[s0 + i] += Math.sin(ph) * gain * env(t, 0.002, dur / 4);
  }
}

function fadeEdges(x, ms = 3) {
  const n = Math.round((ms / 1000) * SR);
  for (let i = 0; i < n && i < x.length; i++) {
    x[i] *= i / n;
    x[x.length - 1 - i] *= i / n;
  }
  return x;
}

/** Make a loop seamless: crossfade the last `xf` seconds into the start. */
function seamless(x, xf = 0.25) {
  const n = Math.round(xf * SR);
  const out = x.slice(0, x.length - n);
  for (let i = 0; i < n; i++) {
    const w = i / n;
    out[i] = out[i] * w + x[x.length - n + i] * (1 - w);
  }
  return out;
}

function normalise(x, peak) {
  let m = 0;
  for (const v of x) m = Math.max(m, Math.abs(v));
  if (m > 0) for (let i = 0; i < x.length; i++) x[i] *= peak / m;
  return x;
}

function writeWav(rel, x) {
  const file = path.join(OUT, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const data = Buffer.alloc(x.length * 2);
  for (let i = 0; i < x.length; i++) data.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(x[i] * 32767))), i * 2);
  const h = Buffer.alloc(44);
  h.write("RIFF", 0);
  h.writeUInt32LE(36 + data.length, 4);
  h.write("WAVE", 8);
  h.write("fmt ", 12);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(1, 22);
  h.writeUInt32LE(SR, 24);
  h.writeUInt32LE(SR * 2, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write("data", 36);
  h.writeUInt32LE(data.length, 40);
  fs.writeFileSync(file, Buffer.concat([h, data]));
  return `${rel} ${(x.length / SR).toFixed(2)}s ${((44 + data.length) / 1024).toFixed(1)} KB`;
}

const made = [];
const sfx = (rel, sec, peak, draw) => {
  const x = buf(sec);
  draw(x);
  made.push(writeWav(rel, fadeEdges(normalise(x, peak))));
};

// ---------------------------------------------------------------- interface (quiet, short, warm)
sfx("sfx/ui/select.wav", 0.09, 0.35, (x) => {
  tone(x, 0, midi(88), 0.08, 0.5, { partials: [1, 2.01], decay: 0.03 });
  noise(x, 0, 0.012, 0.15, { from: 6000, to: 3000, decay: 0.004 });
});
sfx("sfx/ui/open.wav", 0.22, 0.32, (x) => {
  tone(x, 0, midi(76), 0.18, 0.35, { decay: 0.08 });
  tone(x, 0.055, midi(81), 0.16, 0.35, { decay: 0.09 });
});
sfx("sfx/ui/close.wav", 0.2, 0.28, (x) => {
  tone(x, 0, midi(81), 0.16, 0.32, { decay: 0.07 });
  tone(x, 0.05, midi(74), 0.14, 0.32, { decay: 0.07 });
});
sfx("sfx/ui/phone-open.wav", 0.32, 0.34, (x) => {
  // a soft glassy pluck rising a fifth
  tone(x, 0, midi(79), 0.3, 0.35, { partials: [1, 2.0, 4.01], decay: 0.12 });
  tone(x, 0.07, midi(86), 0.24, 0.28, { partials: [1, 2.0, 4.01], decay: 0.1 });
  noise(x, 0, 0.05, 0.05, { from: 9000, to: 4000, decay: 0.02 });
});
sfx("sfx/ui/phone-close.wav", 0.24, 0.28, (x) => {
  tone(x, 0, midi(84), 0.2, 0.3, { partials: [1, 2.0, 4.01], decay: 0.08 });
  tone(x, 0.05, midi(77), 0.18, 0.3, { partials: [1, 2.0, 4.01], decay: 0.08 });
});
sfx("sfx/ui/app-open.wav", 0.12, 0.3, (x) => {
  tone(x, 0, midi(91), 0.1, 0.4, { partials: [1, 3.0], decay: 0.04 });
});
sfx("sfx/ui/map-open.wav", 0.42, 0.26, (x) => {
  noise(x, 0, 0.4, 0.5, { from: 300, to: 2400, attack: 0.12, decay: 0.12 }); // soft unfolding swish
  tone(x, 0.12, midi(72), 0.28, 0.18, { decay: 0.12 });
});
sfx("sfx/ui/step.wav", 0.34, 0.33, (x) => {
  tone(x, 0, midi(84), 0.3, 0.35, { decay: 0.1 });
  tone(x, 0.08, midi(88), 0.26, 0.35, { decay: 0.12 });
});
sfx("sfx/ui/door.wav", 0.32, 0.4, (x) => {
  thump(x, 0, 160, 70, 0.28, 0.7); // the door
  noise(x, 0.01, 0.06, 0.12, { from: 2500, to: 900, decay: 0.02 });
  noise(x, 0.16, 0.03, 0.18, { from: 5000, to: 3000, decay: 0.006 }); // latch
});

// ---------------------------------------------------------------- gameplay
sfx("sfx/gameplay/purchase.wav", 0.42, 0.34, (x) => {
  tone(x, 0, midi(83), 0.3, 0.32, { partials: [1, 2.76, 5.4], decay: 0.14 }); // two bright bells
  tone(x, 0.075, midi(90), 0.34, 0.3, { partials: [1, 2.76, 5.4], decay: 0.16 });
});
sfx("sfx/gameplay/coins.wav", 0.5, 0.33, (x) => {
  for (const [i, n] of [79, 83, 86, 91].entries()) tone(x, i * 0.06, midi(n), 0.3, 0.26, { partials: [1, 2.76], decay: 0.1 });
});
sfx("sfx/gameplay/error.wav", 0.3, 0.3, (x) => {
  tone(x, 0, 220, 0.11, 0.4, { shape: "tri", partials: [1], decay: 0.05 });
  tone(x, 0.13, 196, 0.13, 0.4, { shape: "tri", partials: [1], decay: 0.06 });
});
sfx("sfx/gameplay/success.wav", 0.3, 0.28, (x) => {
  tone(x, 0, midi(79), 0.22, 0.3, { decay: 0.09 });
  tone(x, 0.06, midi(84), 0.22, 0.3, { decay: 0.1 });
});
sfx("sfx/gameplay/reward.wav", 0.75, 0.36, (x) => {
  for (const [i, n] of [72, 76, 79, 84].entries()) tone(x, i * 0.085, midi(n), 0.5, 0.3, { partials: [1, 2.0, 3.01], decay: 0.18 });
});
sfx("sfx/gameplay/achievement.wav", 1.3, 0.4, (x) => {
  for (const [i, n] of [67, 72, 76, 79, 84, 88].entries()) tone(x, i * 0.07, midi(n), 0.9, 0.24, { partials: [1, 2.0, 3.01], decay: 0.3 });
  tone(x, 0.42, midi(72), 0.8, 0.22, { partials: [1, 1.5, 2.0], decay: 0.4 }); // warm chord underneath
  noise(x, 0.4, 0.6, 0.05, { from: 9000, to: 6000, attack: 0.05, decay: 0.2 }); // sparkle
});
sfx("sfx/gameplay/place.wav", 0.28, 0.42, (x) => {
  thump(x, 0, 220, 90, 0.24, 0.8);
  noise(x, 0, 0.05, 0.2, { from: 1800, to: 700, decay: 0.015 });
});
sfx("sfx/gameplay/arrive.wav", 0.6, 0.3, (x) => {
  tone(x, 0, midi(76), 0.5, 0.3, { decay: 0.2 });
  tone(x, 0.12, midi(71), 0.5, 0.3, { decay: 0.22 });
});
sfx("sfx/notifications/message.wav", 0.32, 0.26, (x) => {
  tone(x, 0, midi(86), 0.18, 0.32, { partials: [1, 2.0], decay: 0.06 });
  tone(x, 0.09, midi(91), 0.2, 0.3, { partials: [1, 2.0], decay: 0.07 });
});
sfx("sfx/notifications/notify.wav", 0.4, 0.24, (x) => {
  tone(x, 0, midi(81), 0.35, 0.3, { partials: [1, 3.0], decay: 0.14 });
});
// Footsteps: soft, short, two variants alternated (very quiet in the mix).
for (const [k, f] of [[1, 1400], [2, 1100]]) {
  sfx(`sfx/gameplay/step-${k}.wav`, 0.09, 0.2, (x) => {
    noise(x, 0, 0.08, 0.6, { from: f, to: 300, attack: 0.002, decay: 0.022 });
    thump(x, 0, 120, 60, 0.06, 0.3);
  });
}

// ---------------------------------------------------------------- ambience loops (seamless, gentle)
function loop(rel, sec, peak, draw, xf = 0.3) {
  const x = buf(sec + xf);
  draw(x, sec + xf);
  made.push(writeWav(rel, normalise(seamless(x, xf), peak)));
}
// Keke: a small two-stroke putter. Periodic content uses whole cycles over the loop; noise is crossfaded.
loop("ambient/engine-keke.wav", 2, 0.5, (x) => {
  let y = 0;
  for (let i = 0; i < x.length; i++) {
    const t = i / SR;
    const am = 0.6 + 0.4 * Math.sin(2 * Math.PI * 24 * t) ** 2; // the "putt putt"
    const saw = ((t * 48) % 1) * 2 - 1;
    y += 0.08 * (saw * am - y); // low-passed
    x[i] = y * 0.9 + rand() * 0.04 * am;
  }
});
// Car / taxi / bus: a smoother, lower hum with tyre noise.
loop("ambient/engine-car.wav", 2, 0.45, (x) => {
  let y = 0;
  let n = 0;
  for (let i = 0; i < x.length; i++) {
    const t = i / SR;
    const saw = ((t * 31) % 1) * 2 - 1;
    y += 0.05 * (saw - y);
    n += 0.02 * (rand() - n);
    x[i] = y * 0.8 + n * 1.6 + Math.sin(2 * Math.PI * 62 * t) * 0.15;
  }
});
// Aircraft cabin: steady broadband rumble.
loop("ambient/cabin.wav", 4, 0.45, (x) => {
  let a = 0;
  let b = 0;
  for (let i = 0; i < x.length; i++) {
    a += 0.015 * (rand() - a);
    b += 0.1 * (rand() - b);
    x[i] = a * 2.2 + b * 0.25;
  }
});
// Airport terminal: soft air-conditioned room tone with a faint hum.
loop("ambient/terminal.wav", 4, 0.3, (x) => {
  let a = 0;
  for (let i = 0; i < x.length; i++) {
    const t = i / SR;
    a += 0.03 * (rand() - a);
    x[i] = a * 1.5 + Math.sin(2 * Math.PI * 50 * t) * 0.05;
  }
});
// Lounge / club: heard through walls — a muffled four-on-the-floor kick with a soft bass note (120 bpm).
loop("ambient/club.wav", 2, 0.5, (x) => {
  for (let beat = 0; beat < 4; beat++) thump(x, beat * 0.5, 120, 48, 0.32, 0.9);
  for (const [s, n] of [[0, 33], [1, 36]]) tone(x, s, midi(n), 0.95, 0.25, { partials: [1, 2], decay: 0.35, attack: 0.02 });
  for (let beat = 0; beat < 8; beat++) noise(x, beat * 0.25 + 0.125, 0.03, 0.05, { from: 3000, to: 1500, decay: 0.01 });
}, 0.05);
// Gym: a quiet room with the odd far-off clank of plates.
loop("ambient/gym.wav", 6, 0.3, (x) => {
  let a = 0;
  for (let i = 0; i < x.length; i++) {
    a += 0.03 * (rand() - a);
    x[i] = a * 0.8;
  }
  for (const s of [1.1, 3.7]) {
    tone(x, s, 1260, 0.4, 0.25, { partials: [1, 2.4, 3.9], decay: 0.12 });
    tone(x, s + 0.02, 980, 0.3, 0.15, { partials: [1, 2.6], decay: 0.08 });
  }
});

// A keke/car horn: a short double "pom-pom" of two detuned reedy tones (added last so the seeded noise of
// every sound above is unchanged).
sfx("sfx/gameplay/horn.wav", 0.62, 0.42, (x) => {
  for (const s of [0, 0.3]) {
    tone(x, s, 415, 0.22, 0.5, { partials: [1, 2, 3, 4], decay: 0.5, attack: 0.008, shape: "tri" });
    tone(x, s, 523, 0.22, 0.4, { partials: [1, 2, 3], decay: 0.5, attack: 0.008, shape: "tri" });
  }
});

console.log(made.join("\n"));
