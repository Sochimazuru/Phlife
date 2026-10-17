// Real-GPU visual check: signs in with two test accounts and captures the screenshots used in
// docs/visual-review/after/. Run it with a Chrome that has hardware WebGL (e.g. on Windows:
//   set CHROME_PATH=C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe
//   node scripts/visual/capture.mjs)
// Env: BASE_URL (default http://localhost:3000), CHROME_PATH, OUT_DIR (default ./visual-out),
//      DESK_USER/MOBILE_USER/TEST_PASSWORD for existing local test accounts.
import fs from "node:fs";
import { chromium } from "playwright-core";
const BASE = process.env.BASE_URL || "http://localhost:3000";
const PASS = process.env.TEST_PASSWORD;
if (!PASS) throw new Error("Set TEST_PASSWORD (and DESK_USER / MOBILE_USER) to existing local test accounts.");
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, headless: true, args: ["--enable-gpu", "--ignore-gpu-blocklist", "--disable-gpu-vsync", "--disable-frame-rate-limit"] });
const out = process.env.OUT_DIR || "visual-out";
fs.mkdirSync(out, { recursive: true });
const runs = [
  { user: process.env.DESK_USER, w: 1440, h: 900, extras: true },
  { user: process.env.DESK_USER, w: 1366, h: 768 },
  { user: process.env.MOBILE_USER || process.env.DESK_USER, w: 390, h: 844, mobile: true, extras: true },
];
for (const r of runs) {
  const ctx = await browser.newContext({ viewport: { width: r.w, height: r.h }, deviceScaleFactor: r.mobile ? 2 : 1, isMobile: !!r.mobile, hasTouch: !!r.mobile });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/`, { waitUntil: "networkidle" });
  if (r.extras) await page.screenshot({ path: `${out}/entry-${r.w}x${r.h}.png` });
  await page.getByRole("tab", { name: "Sign in" }).click();
  await page.getByLabel("Username").fill(r.user);
  await page.getByLabel("Password").fill(PASS);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL("**/play**");
  await page.waitForSelector(".loading-screen", { state: "detached", timeout: 120000 });
  await page.waitForTimeout(5000);
  await page.screenshot({ path: `${out}/play-${r.w}x${r.h}.png` });
  if (r.extras) {
    await page.getByRole("button", { name: "Places" }).click();
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${out}/places-${r.w}x${r.h}.png` });
    await page.getByRole("button", { name: "Walk to Creekside Co-Work Hub" }).click();
    await page.locator(".context-card", { hasText: "Co-Work Hub" }).waitFor({ timeout: 60000 });
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${out}/at-hub-${r.w}x${r.h}.png` });
    await page.keyboard.press("e");
    if (r.mobile) await page.locator(".context-card button").click().catch(() => {});
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `${out}/venue-${r.w}x${r.h}.png` });
    await page.getByRole("button", { name: "Close panel" }).click();
    for (let i = 0; i < 6; i++) await page.getByRole("button", { name: "Zoom out" }).click();
    await page.waitForTimeout(2500);
    await page.screenshot({ path: `${out}/overview-${r.w}x${r.h}.png` });
  }
  await ctx.close();
  console.log("done", r.w, r.h);
}
await browser.close();
