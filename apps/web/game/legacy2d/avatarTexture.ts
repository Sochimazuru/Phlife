import type Phaser from "phaser";
import { OUTFITS, type Appearance } from "@phlife/shared";

export const AVATAR_W = 28;
export const AVATAR_H = 44;

const hex = (c: string) => Number.parseInt(c.replace("#", ""), 16);

/** Draw (once) and cache a small front-facing avatar texture for this look. Returns the texture key. */
export function avatarTexture(scene: Phaser.Scene, a: Appearance, outfitId: string): string {
  const key = `av:${a.body}:${a.skin}:${a.hair}:${a.hairColor}:${outfitId}`;
  if (scene.textures.exists(key)) return key;
  const outfit = OUTFITS.find((o) => o.id === outfitId) ?? OUTFITS[0]!;
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  const skin = hex(a.skin);
  const top = hex(outfit.top);
  const bottom = hex(outfit.bottom);
  const cx = AVATAR_W / 2;
  const wide = a.body === "a";

  // legs / wrapper
  g.fillStyle(bottom);
  if (outfit.pattern === "etibo" || outfit.pattern === "lace") g.fillRect(cx - 8, 28, 16, 13);
  else {
    g.fillRect(cx - 7, 28, 6, 13);
    g.fillRect(cx + 1, 28, 6, 13);
  }
  // shoes
  g.fillStyle(0x1f2937);
  g.fillRect(cx - 8, 40, 7, 3);
  g.fillRect(cx + 1, 40, 7, 3);
  // arms
  g.fillStyle(skin);
  g.fillRect(cx - (wide ? 12 : 11), 17, 4, 11);
  g.fillRect(cx + (wide ? 8 : 7), 17, 4, 11);
  // torso
  g.fillStyle(top);
  const tw = wide ? 18 : 16;
  const torsoBottom = outfit.pattern === "etibo" ? 34 : 30;
  g.fillRect(cx - tw / 2, 15, tw, torsoBottom - 15);
  // sleeves
  g.fillRect(cx - tw / 2 - 3, 15, 4, 6);
  g.fillRect(cx + tw / 2 - 1, 15, 4, 6);
  // outfit details
  switch (outfit.pattern) {
    case "hivis":
      g.fillStyle(0xfef08a);
      g.fillRect(cx - tw / 2, 22, tw, 2);
      g.fillRect(cx - 1, 15, 2, 15);
      break;
    case "ankara":
      g.fillStyle(0x16a34a);
      for (let y = 17; y < 29; y += 4) for (let x = cx - tw / 2 + 1; x < cx + tw / 2 - 1; x += 4) g.fillCircle(x + ((y / 4) % 2) * 2, y, 1.2);
      g.fillStyle(0xdc2626);
      g.fillCircle(cx, 21, 1.5);
      break;
    case "etibo":
      g.fillStyle(0xcbd5e1);
      g.fillRect(cx - 1, 15, 2, 6);
      g.fillStyle(0xb45309);
      g.fillCircle(cx, 17, 1);
      break;
    case "hoodie":
      g.fillStyle(0x374151);
      g.fillRect(cx - 5, 24, 10, 4);
      break;
    case "lace":
      g.fillStyle(0xfbcfe8, 0.7);
      for (let y = 17; y < 30; y += 3) for (let x = cx - tw / 2 + 1; x < cx + tw / 2; x += 3) g.fillRect(x, y, 1, 1);
      break;
    default:
      break;
  }
  // head
  g.fillStyle(skin);
  g.fillRect(cx - 2, 12, 4, 4);
  g.fillCircle(cx, 8, 7);
  // eyes
  g.fillStyle(0x111111);
  g.fillRect(cx - 3, 8, 2, 2);
  g.fillRect(cx + 1, 8, 2, 2);
  // hair
  const hair = hex(a.hairColor);
  g.fillStyle(hair);
  switch (a.hair) {
    case "lowcut":
      g.fillRect(cx - 6, 1, 12, 3);
      break;
    case "afro":
      g.fillCircle(cx, 3, 8);
      g.fillStyle(skin);
      g.fillRect(cx - 5, 6, 10, 4);
      break;
    case "braids":
      g.fillRect(cx - 7, 1, 14, 4);
      for (let i = -7; i <= 5; i += 3) g.fillRect(cx + i, 4, 2, 12);
      g.fillStyle(skin);
      g.fillRect(cx - 4, 6, 8, 7);
      g.fillStyle(0x111111);
      g.fillRect(cx - 3, 8, 2, 2);
      g.fillRect(cx + 1, 8, 2, 2);
      break;
    case "bun":
      g.fillRect(cx - 6, 1, 12, 3);
      g.fillCircle(cx, -1 + 2, 3);
      break;
    case "twists":
      for (let i = -6; i <= 6; i += 3) g.fillRect(cx + i - 1, 0, 2, 5);
      break;
    case "locs":
      g.fillRect(cx - 7, 1, 14, 4);
      for (const i of [-8, -5, 3, 6]) g.fillRect(cx + i, 4, 2, 14);
      break;
    case "curls":
      for (let i = -6; i <= 6; i += 3) g.fillCircle(cx + i, 2, 2);
      break;
    default:
      break; // bald
  }
  g.generateTexture(key, AVATAR_W, AVATAR_H);
  g.destroy();
  return key;
}
