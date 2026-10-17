// Download the pinned asset packs into .asset-cache/ (gitignored) and verify their checksums.
// Only needed to rebuild apps/web/public/assets; the game itself never downloads from these URLs.
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { unzipSync } from "fflate";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const cache = path.join(root, ".asset-cache");
const { packs } = JSON.parse(fs.readFileSync(path.join(root, "scripts/assets/sources.json"), "utf8"));

for (const [name, pack] of Object.entries(packs)) {
  if (!pack.url) {
    console.log(`[assets] ${name}: manual download (${pack.manual ?? "see sources.json"})`);
    continue;
  }
  const dir = path.join(cache, name);
  const zipPath = path.join(cache, `${name}.zip`);
  if (fs.existsSync(path.join(dir, ".ok"))) {
    console.log(`[assets] ${name}: cached`);
    continue;
  }
  fs.mkdirSync(cache, { recursive: true });
  if (!fs.existsSync(zipPath)) {
    console.log(`[assets] ${name}: downloading`);
    const res = await fetch(pack.url);
    if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
    fs.writeFileSync(zipPath, Buffer.from(await res.arrayBuffer()));
  }
  const buf = fs.readFileSync(zipPath);
  const sha = createHash("sha256").update(buf).digest("hex");
  if (sha !== pack.sha256) {
    fs.rmSync(zipPath);
    throw new Error(`${name}: checksum mismatch (got ${sha}). The upstream file changed; review it before updating sources.json.`);
  }
  const files = unzipSync(new Uint8Array(buf));
  for (const [rel, data] of Object.entries(files)) {
    if (rel.endsWith("/")) continue;
    const out = path.resolve(dir, rel);
    if (!out.startsWith(dir + path.sep)) throw new Error(`${name}: unsafe path in zip: ${rel}`);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, data);
  }
  fs.writeFileSync(path.join(dir, ".ok"), sha);
  console.log(`[assets] ${name}: extracted ${Object.keys(files).length} files`);
}
