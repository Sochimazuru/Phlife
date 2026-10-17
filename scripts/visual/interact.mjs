// Real-GPU interaction check: creator 3D preview, tap the ground to walk, tap a venue building to walk to
// its door, wheel zoom. Creates a throwaway account. Env: BASE_URL, CHROME_PATH, OUT_DIR.
import fs from "node:fs";
import { chromium } from "playwright-core";
const BASE = process.env.BASE_URL || "http://localhost:3000";
const OUT = process.env.OUT_DIR || "visual-out";
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, headless: true, args: ["--enable-gpu", "--ignore-gpu-blocklist", "--disable-gpu-vsync", "--disable-frame-rate-limit"] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const dbg = async () => (await page.locator("[data-testid=debug]").textContent()) ?? "";
const pos = async () => (/pos (\d+),(\d+)/.exec(await dbg()) ?? []).slice(1).map(Number);
await page.goto(`${BASE}/`, { waitUntil: "networkidle" });
// New account → creator (3D preview) → world
const user = "tap_" + Math.random().toString(36).slice(2, 8).replace(/\d/g, "x");
await page.fill("#username", user);
await page.fill("#password", "visual-check-password-1");
await page.click("button[type=submit]");
await page.waitForSelector("#name");
await page.waitForLoadState("networkidle");
await page.waitForSelector("[aria-label='3D preview of your character'] canvas", { timeout: 30000 });
await page.waitForTimeout(2500);
await page.screenshot({ path: `${OUT}/creator.png` });
await page.fill("#name", "Tapper " + user.slice(4, 8));
await page.getByRole("radio", { name: "Afro" }).click();
await page.waitForTimeout(1200);
await page.screenshot({ path: `${OUT}/creator-afro.png` });
await page.click("button[type=submit]");
await page.waitForURL("**/play**");
await page.goto(`${BASE}/play?debug=1`);
await page.waitForSelector(".loading-screen", { state: "detached", timeout: 120000 });
await page.waitForTimeout(2500);
const start = await pos();
// 1) Tap the ground a little north-east of the player (screen-up/right of centre).
await page.mouse.click(820, 380);
await page.waitForTimeout(4000);
const afterGround = await pos();
// 2) Tap the Bole Spot building via its marker? No — tap the building itself: find the marker position and click just below it (the roof).
const marker = await page.locator(".vmarker", { hasText: "Bole Spot" }).boundingBox();
let venueResult = "marker not on screen";
if (marker) {
  await page.mouse.click(marker.x + marker.width / 2, marker.y + marker.height + 40);
  await page.locator(".context-card", { hasText: "Bole Spot" }).waitFor({ timeout: 30000 }).then(() => (venueResult = "walked to Bole Spot door"), () => (venueResult = "did not arrive"));
}
// 3) Wheel zoom out
const before = await dbg();
await page.mouse.move(720, 450);
for (let i = 0; i < 6; i++) { await page.mouse.wheel(0, 400); await page.waitForTimeout(120); }
await page.waitForTimeout(1500);
await page.screenshot({ path: `${OUT}/zoomed-out.png` });
console.log(JSON.stringify({ start, afterGround, groundMoved: Math.hypot(afterGround[0] - start[0], afterGround[1] - start[1]) > 40, venueResult, before: before.slice(0, 60), after: (await dbg()).slice(0, 80), errors }));
await browser.close();
