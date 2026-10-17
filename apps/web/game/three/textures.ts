// Procedurally painted surface textures (original, generated at load time; no downloads).
// Each is a small tiling canvas sampled in world space, so detail stays crisp at any zoom.
import * as THREE from "three";
import { rng } from "@phlife/shared";

type Paint = (ctx: CanvasRenderingContext2D, size: number, rand: () => number) => void;

function tex(size: number, seed: number, paint: Paint, opts: { repeat?: boolean; srgb?: boolean } = {}): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d")!;
  paint(ctx, size, rng(seed));
  const t = new THREE.CanvasTexture(c);
  if (opts.srgb !== false) t.colorSpace = THREE.SRGBColorSpace;
  if (opts.repeat !== false) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/** Speckle noise: many tiny translucent dots. */
function speckle(ctx: CanvasRenderingContext2D, size: number, rand: () => number, n: number, colors: string[], maxR = 1.6) {
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = colors[Math.floor(rand() * colors.length)]!;
    const r = 0.4 + rand() * maxR;
    ctx.fillRect(rand() * size, rand() * size, r, r);
  }
}

/** Soft blotches for large-scale variation (tile-safe: drawn wrapped). */
function blotches(ctx: CanvasRenderingContext2D, size: number, rand: () => number, n: number, color: string, rMin: number, rMax: number) {
  for (let i = 0; i < n; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = rMin + rand() * (rMax - rMin);
    for (const ox of [-size, 0, size])
      for (const oy of [-size, 0, size]) {
        const g = ctx.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
        g.addColorStop(0, color);
        g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g;
        ctx.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
      }
  }
}

/** Asphalt: warm dark grey with aggregate speckle, patch repairs and faint tyre wear. 1 repeat = 8 m. */
export const asphaltTexture = () =>
  tex(512, 11, (ctx, s, rand) => {
    ctx.fillStyle = "#57585b";
    ctx.fillRect(0, 0, s, s);
    blotches(ctx, s, rand, 16, "rgba(80,80,82,0.25)", 60, 180);
    blotches(ctx, s, rand, 10, "rgba(48,48,50,0.18)", 40, 120);
    speckle(ctx, s, rand, 9000, ["rgba(120,120,120,0.35)", "rgba(36,36,38,0.35)", "rgba(150,145,135,0.25)"], 1.3);
    // Occasional patch repair (slightly darker) — common on PH roads, kept subtle so tiling doesn't show.
    for (let i = 0; i < 2; i++) {
      ctx.fillStyle = `rgba(36,36,38,${0.12 + rand() * 0.08})`;
      ctx.fillRect(rand() * s, rand() * s, 30 + rand() * 60, 20 + rand() * 40);
    }
    // Hairline cracks.
    ctx.strokeStyle = "rgba(20,20,22,0.45)";
    ctx.lineWidth = 1;
    for (let i = 0; i < 10; i++) {
      let x = rand() * s;
      let y = rand() * s;
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let k = 0; k < 6; k++) {
        x += (rand() - 0.5) * 30;
        y += (rand() - 0.5) * 30;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  });

/** Interlocking concrete pavers (sidewalks). 1 repeat = 2 m. */
export const paverTexture = (base = "#bdb5a6", seed = 21) =>
  tex(256, seed, (ctx, s, rand) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, s, s);
    const bw = s / 8;
    const bh = s / 4;
    for (let row = 0; row < 4; row++) {
      for (let col = -1; col < 9; col++) {
        const x = col * bw + (row % 2) * (bw / 2);
        const y = row * bh;
        const shade = 0.88 + rand() * 0.2;
        ctx.fillStyle = `rgba(${Math.round(205 * shade)},${Math.round(198 * shade)},${Math.round(184 * shade)},0.45)`;
        ctx.fillRect(x + 1.5, y + 1.5, bw - 3, bh - 3);
      }
    }
    ctx.strokeStyle = "rgba(90,80,66,0.4)";
    ctx.lineWidth = 1.5;
    for (let row = 0; row <= 4; row++) {
      ctx.beginPath();
      ctx.moveTo(0, row * bh);
      ctx.lineTo(s, row * bh);
      ctx.stroke();
      for (let col = 0; col <= 8; col++) {
        const x = col * bw + (row % 2) * (bw / 2);
        ctx.beginPath();
        ctx.moveTo(x, row * bh);
        ctx.lineTo(x, row * bh + bh);
        ctx.stroke();
      }
    }
    speckle(ctx, s, rand, 1800, ["rgba(90,80,70,0.35)", "rgba(255,255,255,0.18)"], 1.2);
    blotches(ctx, s, rand, 3, "rgba(80,70,55,0.18)", 20, 60);
  });

/** Painted kerb faces: alternating black and white blocks, a familiar Nigerian roadside sight. */
export const kerbTexture = () =>
  tex(256, 31, (ctx, s, rand) => {
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = i % 2 ? "#1f2023" : "#e9e6de";
      ctx.fillRect((i * s) / 4, 0, s / 4, s);
    }
    speckle(ctx, s, rand, 900, ["rgba(90,80,60,0.35)", "rgba(0,0,0,0.2)"], 2);
    // Grime along the bottom.
    const g = ctx.createLinearGradient(0, s * 0.55, 0, s);
    g.addColorStop(0, "rgba(60,45,30,0)");
    g.addColorStop(1, "rgba(60,45,30,0.55)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
  });

/** Plain concrete (quay walls, bridge decks, posts). */
export const concreteTexture = () =>
  tex(256, 41, (ctx, s, rand) => {
    ctx.fillStyle = "#b3aea4";
    ctx.fillRect(0, 0, s, s);
    blotches(ctx, s, rand, 10, "rgba(120,112,100,0.35)", 20, 80);
    speckle(ctx, s, rand, 2500, ["rgba(80,75,70,0.4)", "rgba(255,255,255,0.2)"], 1.3);
  });

/** Weathered timber planks (jetty, stilt walkways). 1 repeat = 3 m. */
export const plankTexture = () =>
  tex(256, 51, (ctx, s, rand) => {
    const n = 8;
    for (let i = 0; i < n; i++) {
      const shade = 0.8 + rand() * 0.35;
      ctx.fillStyle = `rgb(${Math.round(132 * shade)},${Math.round(96 * shade)},${Math.round(62 * shade)})`;
      ctx.fillRect(0, (i * s) / n, s, s / n);
      ctx.fillStyle = "rgba(40,25,12,0.55)";
      ctx.fillRect(0, ((i + 1) * s) / n - 2, s, 2);
      // Butt joints.
      ctx.fillRect(rand() * s, (i * s) / n, 2, s / n);
    }
    speckle(ctx, s, rand, 1500, ["rgba(50,30,15,0.35)", "rgba(200,170,130,0.2)"], 1.5);
  });

/** Corrugated roofing sheet (market sheds, stilt houses): ribs + rust streaks. Tinted per use. */
export const roofSheetTexture = () =>
  tex(128, 61, (ctx, s, rand) => {
    for (let x = 0; x < s; x++) {
      const v = 0.75 + 0.25 * Math.cos((x / s) * Math.PI * 2 * 8);
      ctx.fillStyle = `rgb(${Math.round(255 * v)},${Math.round(255 * v)},${Math.round(255 * v)})`;
      ctx.fillRect(x, 0, 1, s);
    }
    for (let i = 0; i < 18; i++) {
      ctx.fillStyle = `rgba(150,70,30,${0.15 + rand() * 0.25})`;
      ctx.fillRect(rand() * s, rand() * s * 0.6, 1 + rand() * 3, 10 + rand() * 40);
    }
  });

/** High-frequency ground detail, multiplied over the painted ground (greyscale around 1.0). */
export const groundDetailTexture = () =>
  tex(
    256,
    71,
    (ctx, s, rand) => {
      ctx.fillStyle = "#808080";
      ctx.fillRect(0, 0, s, s);
      blotches(ctx, s, rand, 30, "rgba(150,150,150,0.35)", 8, 30);
      blotches(ctx, s, rand, 30, "rgba(90,90,90,0.35)", 8, 30);
      speckle(ctx, s, rand, 6000, ["rgba(170,170,170,0.5)", "rgba(70,70,70,0.5)"], 1.6);
    },
    { srgb: false },
  );

/** Tileable normal map for the water surface (two octaves of soft ripples). */
export const waterNormalTexture = () =>
  tex(
    256,
    81,
    (ctx, s, rand) => {
      const img = ctx.createImageData(s, s);
      const waves: [number, number, number, number][] = [];
      for (let i = 0; i < 9; i++) waves.push([Math.round(1 + rand() * 4), Math.round(-3 + rand() * 6), rand() * Math.PI * 2, 0.4 + rand() * 0.6]);
      for (let y = 0; y < s; y++)
        for (let x = 0; x < s; x++) {
          let dx = 0;
          let dy = 0;
          for (const [kx, ky, ph, a] of waves) {
            const arg = ((kx * x + ky * y) / s) * Math.PI * 2 + ph;
            dx += Math.cos(arg) * kx * a;
            dy += Math.cos(arg) * ky * a;
          }
          const o = (y * s + x) * 4;
          img.data[o] = 128 + dx * 9;
          img.data[o + 1] = 128 + dy * 9;
          img.data[o + 2] = 255;
          img.data[o + 3] = 255;
        }
      ctx.putImageData(img, 0, 0);
    },
    { srgb: false },
  );

/** Soft round shadow used under props and characters (baked contact occlusion). */
export const blobShadowTexture = () =>
  tex(
    64,
    91,
    (ctx, s) => {
      const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      g.addColorStop(0, "rgba(0,0,0,0.55)");
      g.addColorStop(0.6, "rgba(0,0,0,0.25)");
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, s, s);
    },
    { repeat: false },
  );
