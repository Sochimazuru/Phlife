import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["packages/*/test/**/*.test.ts", "apps/server/test/**/*.test.ts", "apps/web/game/**/*.test.ts"],
    environment: "node",
    // Generous: the embedded PGlite database can take tens of seconds to start on a throttled laptop CPU.
    testTimeout: 120_000,
    hookTimeout: 180_000,
    env: { NODE_ENV: "test" },
    pool: "forks",
    // Each PGlite-backed suite is CPU heavy; on a 4-core laptop more parallel forks starve the worker RPC
    // channel ("Timeout calling onTaskUpdate") without finishing any sooner.
    maxWorkers: 2,
    minWorkers: 1,
  },
});
