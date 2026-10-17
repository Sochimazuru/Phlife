import { loadConfig } from "./config";
import { startServer } from "./server";

const config = loadConfig();
const server = await startServer(config);
console.log(`[phlife] game server listening on ${server.url} (db: ${server.db.kind}, env: ${config.nodeEnv})`);
console.log(`[phlife] realtime endpoint ${server.url.replace("http", "ws")}/ws`);
// Never print keys: only whether billing is on, and why not.
console.log(`[phlife] wallet top-up: ${config.billing.enabled ? "Flutterwave TEST MODE enabled" : `disabled — ${config.billing.reason}`}`);

let closing = false;
async function shutdown(signal: string) {
  if (closing) return;
  closing = true;
  console.log(`[phlife] ${signal} received, shutting down`);
  await server.close().catch((err) => console.error(err));
  process.exit(0);
}
process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
