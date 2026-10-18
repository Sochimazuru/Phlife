// End-to-end smoke test in a real browser against a running PHLife (npm run dev / npm start).
// Usage: npm run e2e   (env: E2E_BASE_URL, CHROMIUM_PATH, E2E_SCREENSHOTS=dir)
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";

const BASE = process.env.E2E_BASE_URL || "http://localhost:3000";
// Software WebGL so the 3D client runs in headless CI. Software rendering costs seconds per frame, so the
// gameplay flows run the real 3D client with drawing suspended (?render=off); a separate step checks that
// the renderer builds the city and draws a frame. Visual quality is reviewed on real GPUs (docs/visual-review).
// Software compositing keeps page composition off the SwiftShader GL path (much cheaper on a CPU-only runner).
const LAUNCH_ARGS = ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", ...(process.env.E2E_GPU_COMPOSITING ? [] : ["--disable-gpu-compositing"])];
const PLAY = "/play?quality=low&render=off";
const SHOTS = process.env.E2E_SCREENSHOTS || "";

function findChromium() {
  // Default: Playwright's bundled headless shell. The full Chrome binary in "new headless" mode is many
  // times slower under SwiftShader for this scene (minutes per page load vs ~45 s), so it's opt-in only.
  return process.env.CHROMIUM_PATH || undefined;
}

const log = (msg) => console.log(`[e2e ${new Date().toISOString().slice(11, 19)}] ${msg}`);
const rand = () => Math.random().toString(36).slice(2, 8).replace(/[0-9]/g, "x");
const shot = async (page, name) => {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  // Screenshots are optional artefacts; slow software rendering must not fail a test.
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`), timeout: 120_000 }).catch((e) => console.log(`screenshot ${name} skipped: ${e.message.split("\n")[0]}`));
};

/** Wait until the page is producing frames again (scene building and first uploads cause one long stall). */
const settle = (page) =>
  page.waitForFunction(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true)))), null, { timeout: 1_200_000 });

/** Answers that score highest for the Student path (see packages/shared/src/lifepaths.ts). */
const STUDENT_ANSWERS = ["In the library, or somewhere quiet", "A steady job with promotions", "School first. I want the certificate", "Quiet progress suits me", "Steady and planned"];

async function newPlayer(browser, viewport, label, { answerLifePath = false } = {}) {
  const ctx = await browser.newContext({ viewport, timezoneId: "Africa/Lagos", locale: "en-NG" });
  const page = await ctx.newPage();
  // Software GL on a busy machine can take tens of seconds per frame; Playwright's "stable" check needs frames.
  page.setDefaultTimeout(180_000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.text().startsWith("[phlife]") && console.log(`[${label}] ${m.text()}`));
  const username = `e2e_${rand()}${rand()}`;
  log(`${label}: registering`);
  // The username is the public name in the city; the email is private.
  const name = username;
  await page.goto(BASE, { waitUntil: "networkidle" }); // type only after React has hydrated
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Email").fill(`${username}@example.test`);
  await page.getByLabel("Password", { exact: true }).fill("e2e-local-password-1");
  await page.getByLabel("Confirm password").fill("e2e-local-password-1");
  await page.getByLabel("I'm 18 or older").check();
  await page.getByRole("button", { name: "Create account" }).click();
  // The character: body, hair, clothes, extras (each step a real choice the 3D character wears).
  await page.getByText("Who's moving to PH?").waitFor({ timeout: 60_000 });
  await page.waitForLoadState("networkidle");
  await page.getByRole("radio", { name: label === "Phone" ? "Female" : "Male", exact: true }).click();
  await page.getByRole("radio", { name: "Broad", exact: true }).click();
  await page.getByRole("button", { name: "Next: Hair" }).click();
  await page.getByRole("radio", { name: "Cornrows", exact: true }).click();
  await page.getByRole("button", { name: "Next: Clothes" }).click();
  await page.getByRole("radio", { name: "Polo shirt", exact: true }).click();
  await page.getByRole("radio", { name: "Jeans", exact: true }).click();
  await page.getByRole("button", { name: "Next: Extras" }).click();
  await page.getByRole("radio", { name: "Watch", exact: true }).click();
  await page.getByRole("button", { name: "Save my look" }).click();
  // Then the life path, one question at a time. The suggestion comes only from the answers.
  await page.getByText("What will you build in PH?").waitFor({ timeout: 120_000 });
  if (answerLifePath) {
    for (const a of STUDENT_ANSWERS) await page.getByRole("radio", { name: a, exact: true }).click();
    await page.getByRole("button", { name: /^Start as Student/ }).click();
  } else await page.getByRole("button", { name: "Skip for now" }).click();
  await page.waitForURL("**/play**");
  log(`${label}: created`);
  await page.goto("about:blank"); // enter the world later, once every player has been created
  return { ctx, page, username, name, errors };
}

/** Open the 3D world (drawing suspended, see PLAY) and wait until the realtime connection is up. */
async function enterWorld(p) {
  log(`${p.name}: entering world`);
  await p.page.goto(`${BASE}${PLAY}`, { timeout: 600_000, waitUntil: "domcontentloaded" });
  await p.page.waitForSelector(".stat.online", { timeout: 1_200_000 });
  log(`${p.name}: online`);
  await p.page.waitForSelector(".loading-screen", { state: "detached", timeout: 1_200_000 });
  await settle(p.page);
  log(`${p.name}: in world`);
}

/** Put the phone away like a player: Esc goes from an app to the home screen, then closes the phone. */
async function closePhone(page) {
  for (let i = 0; i < 3 && (await page.locator(".phone-overlay").count()); i++) {
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
  }
  await page.locator(".phone-overlay").waitFor({ state: "detached", timeout: 30_000 });
}

// E2E_ONLY=<regex> runs only the matching steps (setup always runs) — handy when iterating on one flow.
const ONLY = process.env.E2E_ONLY ? new RegExp(process.env.E2E_ONLY) : null;
const step = (t, name, fn) => (ONLY && !ONLY.test(name) ? t.test(name, { skip: "E2E_ONLY" }, fn) : t.test(name, fn));
/** Frames per second over 10 frames (diagnostics in the log). */
const fps = (page) => Promise.race([new Promise((r) => setTimeout(() => r("stalled"), 15_000)), fpsRaw(page)]);
const fpsRaw = (page) => page.evaluate(() => new Promise((r) => { let n = 0; const s = performance.now(); const f = () => (++n < 10 ? requestAnimationFrame(f) : r(Math.round(10000 / (performance.now() - s)))); requestAnimationFrame(f); }));

const cash = async (page) => (await page.locator(".hud-cash b").innerText()).trim();

test("PHLife end-to-end", { timeout: 7_200_000 }, async (t) => {
  // One browser process per player: with software GL, two pages in one browser share a single GPU process,
  // and a live 3D page there can stall the other page's loading for many minutes.
  const browser = await chromium.launch({ executablePath: findChromium(), args: LAUNCH_ARGS });
  const browser2 = await chromium.launch({ executablePath: findChromium(), args: LAUNCH_ARGS });
  try {
    const desk = await newPlayer(browser, { width: 1280, height: 800 }, "Desk");
    const phone = await newPlayer(browser2, { width: 390, height: 844 }, "Phone", { answerLifePath: true });
    await enterWorld(desk);
    await enterWorld(phone);

    await step(t, "the 3D client is running (WebGL, not the 2D fallback)", async () => {
      for (const p of [desk.page, phone.page]) {
        await p.waitForSelector("canvas.world-canvas");
        await p.waitForSelector(".loading-screen", { state: "detached", timeout: 120_000 });
        await p.locator(".anchor .nametag.me").waitFor({ state: "visible", timeout: 30_000 });
      }
    });

    await step(t, "new players start inside their own home and can step outside", async () => {
      for (const p of [desk.page, phone.page]) {
        await p.locator(".leave-btn", { hasText: "Your room" }).waitFor({ timeout: 60_000 });
        await shot(p, `00-${p === desk.page ? "desktop" : "phone"}-home-start`);
        await p.locator(".leave-btn").click();
        await p.locator(".leave-btn").waitFor({ state: "detached", timeout: 60_000 });
      }
    });

    await step(t, "both players see each other in the shared room", async () => {
      // Name tags float over each avatar; other people may be online too, so look for each other by name.
      await desk.page.getByRole("button", { name: `${phone.name}: view profile` }).waitFor({ state: "attached", timeout: 30_000 });
      await phone.page.getByRole("button", { name: `${desk.name}: view profile` }).waitFor({ state: "attached", timeout: 30_000 });
      await shot(desk.page, "01-desktop-world");
      await shot(phone.page, "01-phone-world");
    });

    await step(t, "Mirror: change face and accessory on the live model (desktop)", async () => {
      const p = desk.page;
      await p.getByTestId("phone-btn").click();
      await p.getByRole("button", { name: "Mirror", exact: true }).click();
      await p.getByRole("radio", { name: "Full", exact: true }).click(); // brows (the Mirror opens on Hair)
      await p.locator(".cr-tabs").getByRole("button", { name: "Extras" }).click();
      await p.getByRole("radio", { name: "Glasses", exact: true }).click();
      await p.getByRole("button", { name: "Save look" }).click();
      await p.locator(".toast.success", { hasText: "New look saved" }).first().waitFor();
      await closePhone(p);
    });

    await step(t, "chat reaches the other player and is filtered", async () => {
      await desk.page.getByRole("button", { name: /^Chat/ }).click();
      // Unique per run: the room's recent chat survives a server restart, so an earlier run's line can still be there.
      const hello = `Good evening neighbours ${Date.now().toString(36).slice(-4)}`;
      await desk.page.fill("#chat-input", hello);
      await desk.page.keyboard.press("Enter");
      await phone.page.getByRole("button", { name: /Chat/ }).click();
      await phone.page.getByRole("log", { name: "Messages" }).getByText(hello).waitFor({ timeout: 10_000 });
      // The message also floats as a speech bubble over the sender in the 3D world.
      await phone.page.locator(".bubble", { hasText: hello }).waitFor({ state: "attached", timeout: 10_000 });
      await desk.page.fill("#chat-input", "call 08031234567");
      await desk.page.keyboard.press("Enter");
      await desk.page.getByText(/phone numbers/).first().waitFor({ timeout: 5_000 });
      await shot(phone.page, "02-phone-chat");
      // Tap a name in chat → view their public profile.
      await phone.page.getByRole("button", { name: `${desk.name}: profile and safety options`, exact: true }).first().click();
      await phone.page.getByRole("button", { name: "View profile" }).click();
      await phone.page.getByText("Public profile").waitFor();
      // Work actually done, never a default job title (it used to say "Yard Assistant" for everyone).
      await phone.page.locator(".panel").getByText(/New in PH: no job yet|, Logistics Yard$/).first().waitFor();
      await shot(phone.page, "02b-phone-profile");
      await desk.page.getByRole("button", { name: "Close panel" }).click();
      await phone.page.getByRole("button", { name: "Close panel" }).click();
    });

    await step(t, "onboarding: the chosen life path's first goal is listed (phone)", async () => {
      const p = phone.page;
      await p.getByRole("button", { name: /Goals/ }).click();
      await p.locator(":is(.panel, .phone-app) li.goal-row", { hasText: "First lecture" }).waitFor();
      await p.getByRole("button", { name: "Close panel" }).click();
    });

    await step(t, "walk to the bole spot, buy food, claim the mission (phone)", async () => {
      const p = phone.page;
      await p.getByRole("button", { name: "Map", exact: true }).click();
      await p.locator(".place-row", { hasText: "Bole Spot" }).first().click();
      await p.locator(".place-card").getByRole("button", { name: "Walk" }).click();
      await p.locator(".context-card", { hasText: "Bole Spot" }).waitFor({ timeout: 90_000 });
      await p.locator(".context-card", { hasText: "Bole Spot" }).getByRole("button", { name: "Services" }).click();
      await p.locator(":is(.panel, .phone-app) .list li", { hasText: "Bole & fish" }).getByRole("button").click();
      await p.locator(".toast.success").first().waitFor();
      assert.equal(await cash(p), "₦13,500");
      await shot(p, "03-phone-buka");
      await p.getByRole("button", { name: "Close panel" }).click();
      await p.getByRole("button", { name: /Goals/ }).click();
      await p.locator(":is(.panel, .phone-app) li.goal-row.ready", { hasText: "First taste" }).getByRole("button", { name: /^Claim/ }).click();
      await p.getByRole("button", { name: /completed goal/ }).click();
      await p.locator(":is(.panel, .phone-app) li.goal-row.claimed", { hasText: "First taste" }).waitFor();
      assert.equal(await cash(p), "₦14,500");
      await shot(p, "04-phone-missions");
      await p.getByRole("button", { name: "Close panel" }).click();
    });

    await step(t, "keyboard: walk home, press E to go inside, use the wardrobe spot, place a decoration (desktop)", async () => {
      const p = desk.page;
      log(`fps desk ${await fps(p)} phone ${await fps(phone.page)}`);
      // Desktop skipped the life path at sign-up: the in-game prompt offers it; dismiss for now.
      await p.locator(".context-card.onboard").getByRole("button", { name: "Later" }).click();
      await p.getByRole("button", { name: "Map", exact: true }).click();
      await p.locator(".place-row", { hasText: "Home" }).first().click();
      await p.locator(".place-card").getByRole("button", { name: "Walk" }).click();
      await p.locator(".context-card", { hasText: "Housing Block" }).waitFor({ timeout: 120_000 });
      await p.keyboard.press("e");
      // A real interior: the city hides, the room's own activity spots appear.
      await p.locator(".leave-btn", { hasText: "Your room" }).waitFor({ timeout: 30_000 });
      await p.getByRole("button", { name: "Walk to Wardrobe" }).click();
      await p.locator(".context-card", { hasText: "Wardrobe" }).waitFor({ timeout: 60_000 });
      await shot(p, "05a-desktop-home-interior");
      await p.keyboard.press("e");
      await p.waitForSelector(":is(.panel, .phone-app) .room-grid");
      await p.locator(":is(.panel, .phone-app) .list li", { hasText: "Potted plant" }).getByRole("button").click();
      await p.locator(".toast.success").first().waitFor();
      await p.getByRole("button", { name: "Empty spot 1" }).click();
      await p.getByRole("button", { name: "Place here" }).click();
      await p.getByRole("button", { name: /Spot 1: Potted plant/ }).waitFor();
      await shot(p, "05-desktop-home");
      await p.keyboard.press("Escape");
      await p.waitForSelector(".panel", { state: "detached" });
      await p.locator(".leave-btn").click();
      await p.locator(".leave-btn").waitFor({ state: "detached", timeout: 30_000 });
    });

    await step(t, "ride a keke to the gym: quote, confirm, skip, arrive, charged once (desktop)", async () => {
      const p = desk.page;
      log(`fps desk ${await fps(p)} phone ${await fps(phone.page)}`);
      const before = Number((await cash(p)).replace(/[₦,]/g, ""));
      await p.getByTestId("phone-btn").click();
      await p.getByRole("button", { name: "Rides", exact: true }).click();
      await p.selectOption("#dest", "gym");
      const keke = p.locator(":is(.panel, .phone-app) .list li[role=radio]", { hasText: "Keke" });
      await keke.waitFor({ timeout: 30_000 });
      const fare = Number((await keke.locator(".price").innerText()).replace(/[₦,]/g, ""));
      await keke.click();
      await p.getByRole("button", { name: /^Confirm Keke/ }).click();
      await p.locator(".journey-card").waitFor({ timeout: 30_000 });
      await shot(p, "06a-desktop-ride");
      await p.getByRole("button", { name: "Skip to arrival" }).click();
      await p.locator(".journey-card").waitFor({ state: "detached", timeout: 30_000 });
      await p.locator(".toast.success", { hasText: /arrived/i }).first().waitFor({ timeout: 30_000 });
      await p.waitForFunction((want) => document.querySelector(".hud-cash b")?.textContent?.replace(/[₦,]/g, "").trim() === String(want), before - fare, { timeout: 30_000 });
      await p.locator(".context-card", { hasText: "Iron Rivers Gym" }).waitFor({ timeout: 30_000 });
    });

    await step(t, "go inside the gym and train at a spot (desktop)", async () => {
      const p = desk.page;
      log(`fps desk ${await fps(p)} phone ${await fps(phone.page)}`);
      const before = Number((await cash(p)).replace(/[₦,]/g, ""));
      await p.locator(".context-card", { hasText: "Iron Rivers Gym" }).getByRole("button", { name: /Go inside/ }).click();
      await p.locator(".leave-btn", { hasText: "Gym" }).waitFor({ timeout: 30_000 });
      await p.getByRole("button", { name: "Walk to Weights session" }).click();
      await p.locator(".context-card", { hasText: "Weights session" }).waitFor({ timeout: 60_000 });
      await p.keyboard.press("e");
      await p.locator(":is(.panel, .phone-app) .list li", { hasText: "Weights session" }).getByRole("button", { name: "₦1,500" }).click();
      await p.locator(".toast.success", { hasText: "Weights session done" }).first().waitFor();
      assert.equal(Number((await cash(p)).replace(/[₦,]/g, "")), before - 1_500);
      await shot(p, "06b-desktop-gym");
      await p.getByRole("button", { name: "Close panel" }).click();
      await p.locator(".leave-btn").click();
      await p.locator(".leave-btn").waitFor({ state: "detached", timeout: 30_000 });
    });

    await step(t, "wallet top-ups are clearly unavailable while billing is off; no dead checkout (phone)", async () => {
      const p = phone.page;
      await p.getByTestId("phone-btn").click();
      await p.getByRole("button", { name: "Wallet", exact: true }).click();
      // Billing is off: a calm "coming soon" state, packages only as a preview, no checkout anywhere.
      await p.getByText("Wallet top-ups are coming soon").waitFor();
      await p.locator(".pkg-preview li", { hasText: "Idan" }).waitFor();
      if (await p.getByRole("button", { name: /checkout/i }).count()) throw new Error("a checkout button is visible with billing off");
      await shot(p, "07-phone-wallet");
      await closePhone(p);
    });

    await step(t, "flight board: fares, cabins and insurance from the server; can't overspend (phone)", async () => {
      const p = phone.page;
      await p.getByTestId("phone-btn").click();
      await p.getByRole("button", { name: "Flights", exact: true }).click();
      await p.locator(":is(.panel, .phone-app) .fl-cabin", { hasText: "Business" }).waitFor({ timeout: 30_000 });
      await p.getByLabel("Add baggage insurance").check();
      // Choosing First Class overspends: the button names the exact shortfall and stays disabled.
      await p.locator(".fl-cabin", { hasText: "First Class" }).click();
      const short = p.getByRole("button", { name: /^You need ₦[\d,]+ more$/ });
      await short.waitFor();
      if (await short.isEnabled()) throw new Error("booking button is enabled without enough money");
      await p.locator(".fl-sum .short").first().waitFor();
      await shot(p, "08-phone-flights");
      await closePhone(p);
    });

    await step(t, "PHLife Bank: confirm, send game money to the other player, receipt on both sides (desktop → phone)", async () => {
      const p = desk.page;
      log(`fps desk ${await fps(p)} phone ${await fps(phone.page)}`);
      const before = Number((await cash(p)).replace(/[₦,]/g, ""));
      await p.getByTestId("phone-btn").click();
      // Rotating sponsor strip on the home screen: local creative, labelled as sponsored.
      await p.locator(".phone-ad", { hasText: "Sponsored" }).waitFor();
      await p.getByRole("button", { name: "PHLife Bank", exact: true }).click();
      await p.getByText("Fictional bank · game money only · not connected to real banks").waitFor();
      await p.fill("#bank-to", phone.name);
      await p.fill("#bank-amount", "500");
      await p.getByRole("button", { name: "Review transfer" }).click();
      await p.getByRole("group", { name: "Confirm transfer" }).waitFor();
      await p.getByRole("button", { name: "Send ₦500" }).click();
      await p.getByRole("status").getByText(/^PHB-/).waitFor();
      await p.waitForFunction((want) => document.querySelector(".hud-cash b")?.textContent?.replace(/[₦,]/g, "").trim() === String(want), before - 500, { timeout: 30_000 });
      await shot(p, "09-desktop-bank-receipt");
      await closePhone(p);
      const q = phone.page;
      await q.getByTestId("phone-btn").click();
      await q.getByRole("button", { name: "PHLife Bank", exact: true }).click();
      await q.locator(":is(.panel, .phone-app) .list li", { hasText: `From ${desk.name}` }).waitFor({ timeout: 30_000 });
      await shot(q, "09-phone-bank-history");
      await closePhone(q);
    });

    await step(t, "CV and Jobs: save a CV, see the company registration rules (phone)", async () => {
      const p = phone.page;
      await p.getByTestId("phone-btn").click();
      await p.getByRole("button", { name: "CV", exact: true }).click();
      await p.getByText("Your record (verified by PHLife)").waitFor();
      await p.fill("#cv-head", "Student who cooks a mean bole");
      await p.getByRole("button", { name: "Save CV" }).click();
      await p.locator(".toast.success").first().waitFor();
      await closePhone(p);
      await p.getByTestId("phone-btn").click();
      await p.getByRole("button", { name: "Jobs", exact: true }).click();
      await p.getByRole("tab", { name: "Company" }).click();
      await p.getByRole("button", { name: "Register for ₦25,000" }).waitFor();
      assert.equal(await p.getByRole("button", { name: "Register for ₦25,000" }).isDisabled(), true); // can't afford it yet
      await shot(p, "10-phone-jobs");
      await closePhone(p);
    });

    await step(t, "location sharing: link, public preview, open in PHLife, revoke (desktop → phone)", async () => {
      const p = desk.page;
      await p.getByRole("button", { name: "Map", exact: true }).click();
      await p.locator(".place-row", { has: p.locator("b", { hasText: /^Gym$/ }) }).click();
      await p.getByRole("button", { name: "Share a meeting point" }).click();
      await p.fill("#share-msg", "Meet me <b>here</b>");
      await p.getByRole("button", { name: "Share Gym" }).click();
      const url = await p.locator("#share-url").inputValue({ timeout: 30_000 });
      assert.match(url, /\/meet\/[A-Za-z0-9_-]{20,}$/);
      const q = phone.page;
      await q.goto(url, { timeout: 120_000 });
      await q.getByRole("heading", { name: /Iron Rivers Gym/ }).waitFor({ timeout: 60_000 });
      await q.getByText("Meet me <b>here</b>").waitFor(); // shown as text, never as markup
      assert.equal(await q.locator("blockquote b").count(), 0);
      await shot(q, "12-phone-meet-preview");
      await q.getByRole("button", { name: "Open in PHLife" }).click();
      await q.waitForURL("**/play**", { timeout: 120_000 });
      await q.waitForSelector(".loading-screen", { state: "detached", timeout: 1_200_000 });
      await settle(q);
      await q.getByRole("dialog", { name: "Meeting point" }).getByText(`Meet ${desk.name} at`).waitFor({ timeout: 60_000 });
      await q.getByTestId("share-walk").click();
      await q.getByRole("dialog", { name: "Meeting point" }).waitFor({ state: "detached" });
      // Revoke: the public link stops working.
      await p.getByRole("button", { name: "Turn off" }).first().click();
      await p.locator(".toast", { hasText: "Link turned off" }).first().waitFor();
      const token = url.split("/").pop();
      const status = await q.evaluate(async (t) => (await fetch(`/api/share/${t}`)).status, token);
      assert.equal(status, 404);
      // Hiding the Places drawer keeps the map open; the separate Back button leaves the map.
      await p.getByTestId("map-drawer-hide").click();
      await p.getByTestId("map-places").waitFor();
      assert.equal(await p.locator(".mapmode").count(), 1);
      await p.getByTestId("map-places").click();
      await p.getByTestId("map-drawer").waitFor();
      await p.getByTestId("map-close").click();
      await p.locator(".mapmode").waitFor({ state: "detached" });
    });

    // Cityboy runs late, on the phone tab that the sharing step just reloaded: on headless SwiftShader only, a page
    // stops producing frames after the Cityboy canvas has animated (main thread idle; not seen on a real GPU — see
    // docs/PHLIFE_FEATURE_STATUS.md). The next step reloads that tab anyway.
    await step(t, "Cityboy: start, pause, resume, run ends and the server scores it (phone)", async () => {
      const p = phone.page;
      await p.getByTestId("phone-btn").click();
      await p.getByRole("button", { name: "Cityboy", exact: true }).click();
      await p.getByRole("button", { name: "Start run" }).click();
      await p.locator(".cb-pill", { hasText: " m" }).waitFor({ timeout: 30_000 });
      log(`cityboy running: fps ${await fps(p)}`);
      await p.keyboard.press("p");
      await p.getByRole("dialog", { name: "Cityboy" }).getByText("Paused").waitFor();
      log(`cityboy paused: fps ${await fps(p)} · resume box ${JSON.stringify(await p.getByRole("button", { name: "Resume", exact: true }).boundingBox())}`);
      await p.getByRole("button", { name: "Resume", exact: true }).click();
      // Standing still in the middle lane, the runner meets an obstacle soon.
      for (let i = 0; i < 18 && !(await p.getByText(/Run over|Practice over/).count()); i++) {
        await p.waitForTimeout(10_000);
        const f = await fps(p);
        log(`cityboy: ${(await p.locator(".cb-pill").allInnerTexts()).join(" ")} | ${(await p.locator(".cb-overlay").allInnerTexts()).join(" ").replace(/\s+/g, " ").slice(0, 80)} | fps ${f}`);
        if (f === "stalled" && process.env.E2E_PROFILE && i === 0) {
          const cdp = await p.context().newCDPSession(p);
          await cdp.send("Profiler.enable");
          await cdp.send("Profiler.start");
          await p.waitForTimeout(8000);
          const { profile } = await cdp.send("Profiler.stop");
          const byId = new Map(profile.nodes.map((n) => [n.id, n]));
          const self = new Map();
          for (const id of profile.samples) {
            const n = byId.get(id);
            const k = `${n.callFrame.functionName || "(anon)"} ${n.callFrame.url.split("/").pop()}:${n.callFrame.lineNumber}:${n.callFrame.columnNumber}`;
            self.set(k, (self.get(k) ?? 0) + 1);
          }
          log("profile: " + [...self].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => `${v} ${k}`).join(" | "));
        }
      }
      await p.getByText(/Run over|Practice over/).waitFor({ timeout: 10_000 });
      await p.getByText(/\d+ m · \d+ coins · score \d+/).waitFor();
      await shot(p, "11-desktop-cityboy");
      await closePhone(p);
    });

    await step(t, "server rejects a tampered request from the browser", async () => {
      const status = await desk.page.evaluate(async () => {
        const r = await fetch("/api/actions/work_shift", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ cash: 1_000_000 }) });
        return r.status;
      });
      assert.equal(status, 400);
    });

    await step(t, "state persists across a reload", async () => {
      const before = await cash(phone.page);
      await enterWorld(phone);
      assert.equal(await cash(phone.page), before);
    });

    await step(t, "leaving removes the player from the other's room", async () => {
      await phone.ctx.close();
      await desk.page.getByRole("button", { name: `${phone.name}: view profile` }).waitFor({ state: "detached", timeout: 30_000 });
    });

    await step(t, "the renderer builds the city and draws a frame", async () => {
      // Real-rendering smoke test on software GL (slow but honest: frames are actually drawn here).
      const p = desk.page;
      await p.goto(`${BASE}/play?quality=low&debug=1`, { timeout: 120_000, waitUntil: "domcontentloaded" });
      await p.waitForSelector(".loading-screen", { state: "detached", timeout: 900_000 });
      await p.waitForFunction(() => {
        const m = /draws (\d+)/.exec(document.querySelector("[data-testid=debug]")?.textContent ?? "");
        return !!m && Number(m[1]) > 100;
      }, null, { timeout: 900_000, polling: 2000 });
      await shot(p, "06-desktop-3d-frame");
    });

    await step(t, "no uncaught page errors", () => {
      assert.deepEqual([...desk.errors, ...phone.errors], []);
    });
  } finally {
    await browser.close();
    await browser2.close();
  }
});
