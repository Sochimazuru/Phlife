// The realtime client must read the server's close reason from the "bye" message: Render's edge forwards close
// frames without their status code, so the browser sees 1005 instead of 4000 ("connected elsewhere").
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", () => ({ api: { ticket: async () => ({ ticket: "t" }) } }));

class FakeSocket {
  static last: FakeSocket | null = null;
  static count = 0;
  static OPEN = 1;
  readyState = 1;
  onmessage: ((ev: { data: string }) => void) | null = null;
  onclose: ((ev: { code: number }) => void) | null = null;
  constructor(readonly url: string) {
    FakeSocket.last = this;
    FakeSocket.count++;
  }
  send() {}
  close() {}
  serverSends(msg: unknown) {
    this.onmessage?.({ data: JSON.stringify(msg) });
  }
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  FakeSocket.count = 0;
});

async function online() {
  vi.useFakeTimers();
  vi.stubEnv("NEXT_PUBLIC_WS_URL", "wss://game.example/ws");
  vi.stubGlobal("WebSocket", FakeSocket);
  const { RealtimeClient } = await import("./net");
  const c = new RealtimeClient();
  await c.connect();
  FakeSocket.last!.serverSends({ t: "welcome", you: "u1", room: "r", players: [], space: { id: "city", title: "City" }, x: 0, y: 0 });
  expect(c.status).toBe("online");
  return c;
}

describe("realtime client close handling", () => {
  it("stays offline when replaced elsewhere, even when the proxy strips the close code (1005)", async () => {
    const c = await online();
    FakeSocket.last!.serverSends({ t: "bye", code: 4000, reason: "connected elsewhere" });
    FakeSocket.last!.onclose!({ code: 1005 });
    expect(c.status).toBe("offline");
    await vi.advanceTimersByTimeAsync(60_000);
    expect(FakeSocket.count).toBe(1); // no reconnect that would knock the other tab off
  });

  it("still reconnects after an ordinary drop", async () => {
    const c = await online();
    FakeSocket.last!.onclose!({ code: 1006 });
    expect(c.status).toBe("reconnecting");
    await vi.advanceTimersByTimeAsync(2_000);
    expect(FakeSocket.count).toBe(2);
  });
});
