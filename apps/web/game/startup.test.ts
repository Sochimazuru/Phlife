// Regression tests for the /play startup fixes: texture memory, interrupted-load detection, device tiers and
// riding out a game server that is waking up.
import { afterEach, describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { MAP_H, MAP_W } from "@phlife/shared";
import { GROUND_PPM } from "./three/ground";
import { freeSourceAfterUpload } from "./three/palette";
import { lighterQuality, recommendedQuality } from "./three/quality";
import { beginWorldLoad, endWorldLoad } from "../lib/loadGuard";
import { ApiError, api, onServerWaking, retryableStatus } from "../lib/api";

describe("texture memory", () => {
  it("keeps the painted ground within a 2304² canvas on every tier", () => {
    // 4 px/m on the 760 m map was a 3040² canvas (37 MB) plus a 49 MB texture with mipmaps.
    for (const ppm of Object.values(GROUND_PPM)) expect(Math.max(MAP_W, MAP_H) * ppm).toBeLessThanOrEqual(2304);
    expect(GROUND_PPM.low).toBeLessThan(GROUND_PPM.medium);
    expect(GROUND_PPM.medium).toBeLessThan(GROUND_PPM.high);
  });

  it("frees a one-off canvas once its texture is on the GPU, and only once", () => {
    const canvas = { width: 2048, height: 2048, getContext: () => null };
    const tex = freeSourceAfterUpload(new THREE.Texture(canvas as unknown as HTMLCanvasElement));
    expect(canvas.width).toBe(2048); // untouched until the upload happens
    tex.onUpdate!(tex); // three.js calls this right after uploading
    expect([canvas.width, canvas.height]).toEqual([0, 0]);
    expect(tex.onUpdate).toBeNull();
  });
});

describe("graphics tier for the device", () => {
  it("starts lighter on low-memory devices and software rendering", () => {
    expect(recommendedQuality(false, {})).toBe("high");
    expect(recommendedQuality(false, { deviceMemory: 8 })).toBe("high");
    expect(recommendedQuality(false, { deviceMemory: 4 })).toBe("medium");
    expect(recommendedQuality(false, { deviceMemory: 2 })).toBe("low");
    expect(recommendedQuality(false, { coarseSmall: true })).toBe("medium");
    expect(recommendedQuality(true, { deviceMemory: 8 })).toBe("low");
  });
  it("steps down one tier after an interrupted load", () => {
    expect(lighterQuality("high")).toBe("medium");
    expect(lighterQuality("medium")).toBe("low");
    expect(lighterQuality("low")).toBe("low");
  });
});

describe("interrupted-load detection", () => {
  const store = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
  afterEach(() => store.clear());

  it("counts attempts that never reached the city, and forgets them once one succeeds", () => {
    expect(beginWorldLoad()).toBe(0); // first visit
    expect(beginWorldLoad()).toBe(1); // the tab died before endWorldLoad
    expect(beginWorldLoad()).toBe(2);
    endWorldLoad();
    expect(beginWorldLoad()).toBe(0);
  });
  it("ignores an unfinished attempt from long ago", () => {
    store.set("phlife.worldLoad", JSON.stringify({ at: Date.now() - 2 * 60 * 60_000, tries: 3 }));
    expect(beginWorldLoad()).toBe(0);
  });
  it("works when storage is blocked", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
      removeItem: () => {
        throw new Error("blocked");
      },
    });
    expect(beginWorldLoad()).toBe(0);
    expect(() => endWorldLoad()).not.toThrow();
  });
});

describe("a game server that is waking up", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  const proxy = (status: number) => new Response("<html>Bad gateway</html>", { status, headers: { "content-type": "text/html" } });
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

  it("retries proxy 502s for a GET, reports waking, then succeeds", async () => {
    vi.useFakeTimers();
    const fetch = vi.fn().mockResolvedValueOnce(proxy(502)).mockResolvedValueOnce(proxy(503)).mockResolvedValueOnce(json(200, { user: null, hasCharacter: false }));
    vi.stubGlobal("fetch", fetch);
    const seen: boolean[] = [];
    const off = onServerWaking((w) => seen.push(w));
    const p = api.me();
    await vi.runAllTimersAsync();
    await expect(p).resolves.toEqual({ user: null, hasCharacter: false });
    off();
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(seen).toEqual([false, true, false]);
  });

  it("never retries an error the game server itself returned", async () => {
    const fetch = vi.fn().mockResolvedValue(json(503, { error: { code: "maintenance", message: "Back soon." } }));
    vi.stubGlobal("fetch", fetch);
    await expect(api.me()).rejects.toMatchObject({ status: 503, code: "maintenance" });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("gives up after the wake-up budget with a clear message", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => proxy(502)));
    const p = api.me().catch((e: unknown) => e);
    await vi.runAllTimersAsync();
    const err = (await p) as ApiError;
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(502);
    expect(err.message).toMatch(/unavailable/);
  });

  it("pings the game service directly while it wakes (proxied requests don't wake it)", async () => {
    vi.useFakeTimers();
    vi.stubEnv("NEXT_PUBLIC_WS_URL", "wss://game.example.test/ws");
    const fetch = vi.fn(async (url: string) => (url.startsWith("https://game.example.test") ? new Response(null, { status: 200 }) : fetch.mock.calls.filter(([u]) => !String(u).startsWith("https://game")).length < 3 ? proxy(502) : json(200, { user: null, hasCharacter: false })));
    vi.stubGlobal("fetch", fetch);
    const p = api.me();
    await vi.runAllTimersAsync();
    await p;
    const pings = fetch.mock.calls.filter(([u]) => String(u) === "https://game.example.test/api/health");
    expect(pings.length).toBe(1); // once per 20 s, not on every retry
    vi.unstubAllEnvs();
  });

  it("retries a POST only when the request can't have reached the server", () => {
    expect(retryableStatus("POST", 502)).toBe(true);
    expect(retryableStatus("POST", 503)).toBe(true);
    expect(retryableStatus("POST", 504)).toBe(false); // the server may have handled it
    expect(retryableStatus("GET", 504)).toBe(true);
    expect(retryableStatus("GET", 500)).toBe(true); // a bare 500 from the proxy while the service starts
    expect(retryableStatus("POST", 500)).toBe(false);
  });
});
