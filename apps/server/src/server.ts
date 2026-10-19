import { scheduleRetention } from "./services/retention";
import http from "node:http";
import type { AddressInfo } from "node:net";
import type { Config } from "./config";
import { openDb, type Db } from "./db/adapter";
import { migrate } from "./db/migrate";
import { Bus } from "./events";
import { createApp } from "./http/app";
import type { Mailer } from "./services/mail";
import { World } from "./realtime/world";
import type { PaymentProvider } from "./services/billing";
import { settleOverdue } from "./services/travel";

export interface RunningServer {
  db: Db;
  world: World;
  http: http.Server;
  url: string;
  close(): Promise<void>;
}

/** Boot DB (with migrations), HTTP API and realtime rooms. Used by index.ts and by integration tests. */
export async function startServer(config: Config, opts: { db?: Db; payments?: PaymentProvider; mailer?: Mailer } = {}): Promise<RunningServer> {
  const db = opts.db ?? (await openDb(config.databaseUrl));
  await migrate(db);
  const bus = new Bus();
  const world = new World({ db, config, bus, settleOverdue: (userId) => settleOverdue(db, userId) });
  const app = createApp({ db, config, bus, onlineCount: () => world.online, roomSummary: () => world.roomSummary(), world, payments: opts.payments, mailer: opts.mailer });
  const server = http.createServer(app);
  world.attach(server);
  await new Promise<void>((resolve) => server.listen(config.port, config.host, resolve));
  // Daily retention clean-up (a dry run unless RETENTION_ENFORCE=true; never in tests).
  const retention = config.nodeEnv === "test" ? null : scheduleRetention(db, process.env.RETENTION_ENFORCE === "true");
  const { port } = server.address() as AddressInfo;
  return {
    db,
    world,
    http: server,
    url: `http://${config.host}:${port}`,
    async close() {
      retention?.stop();
      await world.close();
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      if (!opts.db) await db.close();
    },
  };
}
