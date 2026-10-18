import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";

// One .env at the repository root configures both apps. Only web-relevant keys are read here, so
// server settings such as NODE_ENV or PORT never leak into the Next.js process.
try {
  const file = path.join(path.dirname(fileURLToPath(import.meta.url)), "../../.env");
  const vars = parseEnv(fs.readFileSync(file, "utf8"));
  for (const key of ["API_ORIGIN", "NEXT_PUBLIC_WS_PORT", "NEXT_PUBLIC_WS_URL"]) {
    if (vars[key] && process.env[key] === undefined) process.env[key] = vars[key];
  }
} catch {
  // no .env: defaults apply
}

// Version for the 3D model URLs: a hash of the model files, so they can be cached for a year and a rebuilt
// model is fetched under a new URL. (Served with max-age=0 they were downloaded again on every visit.)
let assetVersion = "dev";
try {
  const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "public/assets/models");
  const hash = crypto.createHash("sha256");
  for (const f of fs.readdirSync(dir).filter((f) => f.endsWith(".glb")).sort()) hash.update(f).update(fs.readFileSync(path.join(dir, f)));
  assetVersion = hash.digest("hex").slice(0, 12);
} catch {
  // no models folder: unversioned URLs, short caching
}

/** @type {import('next').NextConfig} */
const API_ORIGIN = process.env.API_ORIGIN || "http://127.0.0.1:2567";

const nextConfig = {
  reactStrictMode: true,
  transpilePackages: ["@phlife/shared"],
  poweredByHeader: false,
  // The dev-mode badge sits over the bottom navigation on phones.
  devIndicators: false,
  env: {
    NEXT_PUBLIC_WS_PORT: process.env.NEXT_PUBLIC_WS_PORT || "2567",
    NEXT_PUBLIC_WS_URL: process.env.NEXT_PUBLIC_WS_URL || "",
    NEXT_PUBLIC_ASSET_VERSION: assetVersion,
    // The commit this web build came from (Render sets RENDER_GIT_COMMIT during builds); shown in the console.
    NEXT_PUBLIC_BUILD_COMMIT: (process.env.RENDER_GIT_COMMIT || "").slice(0, 7),
  },
  // The browser talks to one origin; Next forwards /api/* to the game server so the
  // session cookie stays first-party.
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${API_ORIGIN}/api/:path*` }];
  },
  async headers() {
    // Content Security Policy. Next.js hydration needs inline scripts ('unsafe-inline'); dev mode also needs
    // 'unsafe-eval' for fast refresh. Three.js needs blob:/data: images (canvas textures, thumbnails) and no
    // eval. The realtime socket is a different origin in local dev (port 2567), so ws:/wss: are allowed
    // unless NEXT_PUBLIC_WS_URL pins it to one endpoint.
    const dev = process.env.NODE_ENV !== "production";
    // The realtime socket's host, plus its https form: the client pings it to wake a sleeping game service.
    const ws = process.env.NEXT_PUBLIC_WS_URL
      ? `${new URL(process.env.NEXT_PUBLIC_WS_URL).origin.replace(/^http/, "ws")} ${new URL(process.env.NEXT_PUBLIC_WS_URL.replace(/^ws/, "http")).origin}`
      : "ws: wss:";
    const csp = [
      "default-src 'self'",
      `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob:",
      "font-src 'self' data:",
      // GLTFLoader reads embedded textures through blob: URLs.
      `connect-src 'self' blob: data: ${ws}`,
      "worker-src 'self' blob:",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join("; ");
    const headers = [
      { key: "Content-Security-Policy", value: csp },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Referrer-Policy", value: "same-origin" },
      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
      { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
    ];
    // HSTS only when the deployment is served over HTTPS (set by the hosting configuration).
    if (process.env.ENABLE_HSTS === "true") headers.push({ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" });
    return [
      { source: "/:path*", headers },
      // Models are requested as ?v=<content hash> (see assetVersion), so a cached copy is never stale.
      { source: "/assets/models/:file*", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
      // Music and sound effects change rarely: reuse for a day, refresh in the background after that.
      // Creator thumbnails and welcome-page renders: reuse for a day, refresh in the background after that.
      { source: "/assets/wardrobe/:file*", headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }] },
      { source: "/assets/welcome/:file*", headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }] },
      { source: "/audio/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }] },
    ];
  },
};

export default nextConfig;
