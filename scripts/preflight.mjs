// Runs before `npm run dev` / `npm start`: fail fast with a clear message instead of starting a second
// PHLife next to one that is already running (which used to kill the new stack with EADDRINUSE).
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const mode = process.env.npm_lifecycle_event === "start" ? "start" : "dev";
const ports = [
  { name: "game server", host: process.env.HOST || "127.0.0.1", port: Number(process.env.PORT || 2567) },
  { name: "web app", host: "::", port: Number(process.env.WEB_PORT || 3000) },
];

const canListen = ({ host, port }) =>
  new Promise((resolve) => {
    const srv = net.createServer();
    srv.once("error", () => resolve(false));
    srv.listen(port, host, () => srv.close(() => resolve(true)));
  });

/** Best effort: "pid 123 (next-server)" from `ss` on Linux/WSL. */
function owner(port) {
  try {
    const out = execFileSync("ss", ["-ltnpH", `sport = :${port}`], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    const m = out.match(/\("([^"]+)",pid=(\d+)/);
    return m ? `PID ${m[2]} (${m[1]})` : "another process";
  } catch {
    return "another process";
  }
}

const problems = [];
for (const p of ports) {
  if (!(await canListen(p))) problems.push(`  - port ${p.port} (${p.name}) is already in use by ${owner(p.port)}`);
}

const lock = path.join(root, "data", "pglite.lock");
if ((process.env.DATABASE_URL || "pglite://data/pglite") === "pglite://data/pglite" && fs.existsSync(lock)) {
  const pid = Number(fs.readFileSync(lock, "utf8").trim());
  let alive = false;
  try {
    process.kill(pid, 0);
    alive = true;
  } catch (err) {
    alive = err.code === "EPERM";
  }
  if (alive) problems.push(`  - the database ./data/pglite is open in PID ${pid}`);
}

if (problems.length) {
  console.error(`[preflight] PHLife looks like it is already running:\n${problems.join("\n")}`);
  console.error("[preflight] Use the running copy at http://localhost:3000, or stop it (Ctrl+C in its terminal) and try again.");
  process.exit(1);
}

if (mode === "start") {
  const serverOut = path.join(root, "apps/server/dist/index.js");
  const webOut = path.join(root, "apps/web/.next/BUILD_ID");
  if (!fs.existsSync(serverOut) || !fs.existsSync(webOut)) {
    console.error("[preflight] No production build found. Run `npm run build` first (or use `npm run dev`).");
    process.exit(1);
  }
  const newest = (dir) =>
    fs.readdirSync(dir, { recursive: true, withFileTypes: true }).reduce((max, e) => {
      if (!e.isFile()) return max;
      return Math.max(max, fs.statSync(path.join(e.parentPath, e.name)).mtimeMs);
    }, 0);
  const srcTime = Math.max(newest(path.join(root, "apps/server/src")), newest(path.join(root, "packages/shared/src")));
  if (srcTime > fs.statSync(serverOut).mtimeMs) {
    console.error("[preflight] The server source is newer than its build. Run `npm run build` first.");
    process.exit(1);
  }
}
