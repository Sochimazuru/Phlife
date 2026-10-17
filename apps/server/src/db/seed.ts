// Demo seed data: a few neighbours with progress, a council election in progress, and a demo login.
// No passwords are stored in source: the demo password comes from DEMO_PASSWORD or is generated and printed.
import { randomBytes } from "node:crypto";
import { hashPassword } from "../auth/passwords";
import { createCharacter } from "../services/character";
import { currentTerm } from "../services/council";
import type { Db } from "./adapter";

const NEIGHBOURS = [
  { username: "demo_tonye", name: "Tonye", appearance: { body: "a", skin: "#5c3a24", hair: "lowcut", hairColor: "#111111" }, xp: [320, 40, 0], slogan: "Light for every street, jobs for every hand" },
  { username: "demo_ibinabo", name: "Ibinabo", appearance: { body: "b", skin: "#6f4630", hair: "braids", hairColor: "#3b2314" }, xp: [0, 60, 330], slogan: "Fair market prices for all traders" },
  { username: "demo_chidi", name: "Chidi", appearance: { body: "a", skin: "#8a5a3c", hair: "afro", hairColor: "#111111" }, xp: [40, 280, 0], slogan: "Cheaper data, more hustle" },
] as const;

export async function seed(db: Db, log: (s: string) => void = console.log) {
  const [existing] = await db.query("SELECT 1 FROM users WHERE username = 'demo'");
  if (existing) {
    log("[seed] demo data already present; skipping. To set the demo password: npm run db:demo-password");
    return;
  }
  const demoPassword = process.env.DEMO_PASSWORD || randomBytes(9).toString("base64url");
  await db.tx(async (q) => {
    const term = await currentTerm(q);
    for (const n of NEIGHBOURS) {
      // Neighbours get random, unprinted passwords: they exist for presence/council demo only.
      const [u] = await q.query<{ id: string }>("INSERT INTO users (username, password_hash) VALUES ($1, $2) RETURNING id", [
        n.username,
        await hashPassword(randomBytes(18).toString("hex")),
      ]);
      await createCharacter(q, u!.id, { name: n.name, appearance: n.appearance });
      await q.query("UPDATE characters SET xp_employee = $2, xp_freelance = $3, xp_business = $4 WHERE user_id = $1", [u!.id, ...n.xp]);
      await q.query("INSERT INTO council_candidates (term_id, user_id, slogan) VALUES ($1, $2, $3)", [term.id, u!.id, n.slogan]);
    }
    const ids = await q.query<{ user_id: string }>(
      "SELECT c.user_id FROM characters c JOIN users u ON u.id = c.user_id WHERE u.username LIKE 'demo\\_%' ORDER BY u.username",
    );
    // Two neighbours vote for the first candidate so the election is not empty.
    for (const voter of ids.slice(1)) {
      await q.query("INSERT INTO council_votes (term_id, voter_id, candidate_id) VALUES ($1, $2, $3)", [term.id, voter.user_id, ids[0]!.user_id]);
    }
    const [demo] = await q.query<{ id: string }>("INSERT INTO users (username, password_hash) VALUES ('demo', $1) RETURNING id", [
      await hashPassword(demoPassword),
    ]);
    await createCharacter(q, demo!.id, { name: "Demo Resident", appearance: { body: "b", skin: "#a9714d", hair: "twists", hairColor: "#111111" } });
  });
  log("[seed] created 3 neighbours, a council election, and a demo account");
  log(`[seed] demo login → username: demo   password: ${process.env.DEMO_PASSWORD ? "(value of DEMO_PASSWORD)" : demoPassword}`);
}
