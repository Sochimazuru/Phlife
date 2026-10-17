// Dev-only harness: renders the world with a fake network (no server needed). Bundled by esbuild for
// visual checks; not imported by the app.
import * as shared from "@phlife/shared";
import { INTERIORS, SPAWN, SKIN_TONES, HAIR_STYLES, OUTFITS, TILE, interiorSpawn, type PlayerView, type ServerMessage } from "@phlife/shared";
import { WorldView } from "./WorldView";
import { ambientState } from "./flightPaths";

const params = new URLSearchParams(location.search);
const listeners = new Set<(m: ServerMessage) => void>();
const net = {
  you: "me",
  on(fn: (m: ServerMessage) => void) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  move() {},
  chat() {},
};
const host = document.getElementById("host")!;
if (params.has("preview")) {
  // Creator-preview close-ups: ?preview&hair=afro&body=b&face=bright&acc=glasses&outfit=ankara_shirt&skin=2
  const { CharacterPreview } = await import("./CharacterPreview");
  const p = new CharacterPreview(host);
  const look = { body: (params.get("body") ?? "a") as "a" | "b", skin: SKIN_TONES[Number(params.get("skin") ?? 1)]!, hair: params.get("hair") ?? "lowcut", hairColor: "#111111", face: params.get("face") ?? "calm", accessory: params.get("acc") ?? "none" };
  p.setLook(look, params.get("outfit") ?? "plain_tee");
  await p.init();
  (window as unknown as { __ready: boolean; preview: unknown }).__ready = true;
  (window as unknown as { preview: unknown }).preview = p;
  throw new Error("preview mode");
}
const view = new WorldView(host, {
  net: net as never,
  meId: "me",
  onNear: () => {},
  onPlayerTap: (id) => console.log("tap", id),
  onPlayers: () => {},
  serverOffsetMs: () => Number(params.get("offset") ?? 0),
  onReady: () => {
    const inside = params.get("interior");
    const sp = inside && INTERIORS[inside] ? interiorSpawn(INTERIORS[inside]!) : null;
    const at = params.get("at")?.split(",").map(Number) ?? (sp ? [sp.x * TILE, sp.z * TILE] : [SPAWN.x, SPAWN.y]);
    const players: PlayerView[] = [{ id: "me", name: "Me", appearance: { body: "b", skin: SKIN_TONES[1], hair: "braids", hairColor: "#111111" }, outfit: "ankara_shirt", x: at[0]!, y: at[1]! }];
    if (params.has("lineup")) {
      let i = 0;
      for (const body of ["a", "b"] as const)
        for (const hair of HAIR_STYLES) {
          const top = shared.TOPS[i % shared.TOPS.length]!.id;
          const bottom = shared.BOTTOMS[(i * 3) % shared.BOTTOMS.length]!.id;
          players.push({
            id: `p${i}`,
            name: `${body}-${hair}`,
            appearance: { body, build: shared.BODY_BUILDS[i % 3], skin: SKIN_TONES[i % 6]!, hair, hairColor: "#111111", top, topColor: shared.TOP_COLORS[(i * 5) % 8], bottom, bottomColor: bottom === "jeans" ? shared.DENIM_COLORS[i % 4] : shared.BOTTOM_COLORS[i % 6], accessories: i % 4 === 0 ? ["sunglasses"] : i % 5 === 0 ? ["watch", "chain"] : [] },
            outfit: i % 7 === 3 ? OUTFITS[i % OUTFITS.length]!.id : "plain_tee",
            x: at[0]! - 160 + (i % 6) * 64,
            y: at[1]! - 96 + Math.floor(i / 6) * 96,
          });
          i++;
        }
    }
    const space = inside ? { id: `venue:${inside}`, interior: inside, title: inside } : { id: "city", title: "Port Harcourt" };
    for (const fn of listeners) fn({ t: "welcome", you: "me", room: "dev", players, space, x: at[0]!, y: at[1]! });
    (window as unknown as { __ready: boolean }).__ready = true;
  },
});
(window as unknown as { view: WorldView }).view = view;
(window as unknown as { shared: typeof shared }).shared = shared;
// Airport checks pin the schedule (view.debugAirportS) and aim the camera at the ambient airliner.
(window as unknown as { flight: unknown }).flight = { ambientState };
// Visual tests can inject server messages (spaces, journeys) directly.
(window as unknown as { emit: (m: ServerMessage) => void }).emit = (m) => {
  for (const fn of listeners) fn(m);
};
view.init().catch((e) => {
  console.error(e);
  document.body.dataset.error = String(e?.stack ?? e);
});
