-- Admin role, analytics events and an admin audit trail. Additive only: no existing rows are changed except
-- the new columns' defaults (every existing user is a player; every existing payment order was test mode,
-- because live keys have always been refused).

ALTER TABLE users ADD COLUMN IF NOT EXISTS role text NOT NULL DEFAULT 'player' CHECK (role IN ('player', 'admin'));

ALTER TABLE payment_orders ADD COLUMN IF NOT EXISTS mode text NOT NULL DEFAULT 'test' CHECK (mode IN ('test', 'live'));

-- Versioned product events. `source` says who reported it: 'server' events are authoritative facts the
-- server observed (venue entered, chat sent — never the message, connection opened); 'client' events are
-- sampled UI interactions from an allow-list (phone opened, app launched, map searched). Money is never
-- measured from here: the ledger is the source of truth for every currency figure.
CREATE TABLE IF NOT EXISTS analytics_events (
  id bigserial PRIMARY KEY,
  event_id text NOT NULL UNIQUE,
  schema_version smallint NOT NULL DEFAULT 1,
  name text NOT NULL,
  category text NOT NULL,
  source text NOT NULL CHECK (source IN ('server', 'client')),
  user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  session_id text,
  props jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS analytics_events_time ON analytics_events (created_at);
CREATE INDEX IF NOT EXISTS analytics_events_name_time ON analytics_events (name, created_at);
CREATE INDEX IF NOT EXISTS analytics_events_user_time ON analytics_events (user_id, created_at);

CREATE TABLE IF NOT EXISTS admin_audit (
  id bigserial PRIMARY KEY,
  admin_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  action text NOT NULL,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS admin_audit_time ON admin_audit (created_at DESC);

CREATE TABLE IF NOT EXISTS analytics_meta (
  key text PRIMARY KEY,
  value text NOT NULL
);
INSERT INTO analytics_meta (key, value) VALUES ('tracking_started_at', now()::text) ON CONFLICT (key) DO NOTHING;

-- Supporting indexes for dashboard range queries over existing tables.
CREATE INDEX IF NOT EXISTS ledger_time ON ledger (created_at);
CREATE INDEX IF NOT EXISTS users_created ON users (created_at);
