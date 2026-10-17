-- PHLife initial schema. All money columns are whole game-naira (BIGINT).

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username text NOT NULL,
  password_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_username_lower ON users (lower(username));

CREATE TABLE sessions (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE INDEX sessions_user ON sessions (user_id);

CREATE TABLE characters (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL,
  appearance jsonb NOT NULL,
  outfit text NOT NULL,
  cash bigint NOT NULL CHECK (cash >= 0),
  energy int NOT NULL CHECK (energy BETWEEN 0 AND 100),
  energy_at timestamptz NOT NULL,
  fullness int NOT NULL CHECK (fullness BETWEEN 0 AND 100),
  home text NOT NULL,
  rent_paid_until timestamptz NOT NULL,
  stand_tier text NOT NULL DEFAULT 'stand',
  data_credits int NOT NULL DEFAULT 0 CHECK (data_credits >= 0),
  xp_employee int NOT NULL DEFAULT 0 CHECK (xp_employee >= 0),
  xp_freelance int NOT NULL DEFAULT 0 CHECK (xp_freelance >= 0),
  xp_business int NOT NULL DEFAULT 0 CHECK (xp_business >= 0),
  stats jsonb NOT NULL DEFAULT '{}'::jsonb,
  daily_streak int NOT NULL DEFAULT 0,
  last_daily date,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX characters_name_lower ON characters (lower(name));

CREATE TABLE inventory (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  item_id text NOT NULL,
  qty int NOT NULL CHECK (qty >= 0),
  PRIMARY KEY (user_id, item_id)
);

CREATE TABLE home_decor (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  slot int NOT NULL CHECK (slot >= 0),
  item_id text NOT NULL,
  PRIMARY KEY (user_id, slot)
);

CREATE TABLE cooldowns (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  key text NOT NULL,
  until timestamptz NOT NULL,
  PRIMARY KEY (user_id, key)
);

-- Every money movement is one row. (user_id, kind, ref) is unique when ref is set, which makes
-- one-off rewards (daily, missions, fees) idempotent at the database level.
CREATE TABLE ledger (
  id bigserial PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  delta bigint NOT NULL CHECK (delta <> 0),
  balance_after bigint NOT NULL CHECK (balance_after >= 0),
  kind text NOT NULL,
  ref text,
  meta jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX ledger_user_kind_ref ON ledger (user_id, kind, ref) WHERE ref IS NOT NULL;
CREATE INDEX ledger_user_time ON ledger (user_id, created_at DESC);

CREATE TABLE mission_claims (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  mission_id text NOT NULL,
  claimed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, mission_id)
);

CREATE TABLE daily_claims (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day date NOT NULL,
  streak int NOT NULL,
  reward int NOT NULL,
  claimed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, day)
);

CREATE TABLE blocks (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  blocked_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, blocked_id),
  CHECK (user_id <> blocked_id)
);

CREATE TABLE reports (
  id bigserial PRIMARY KEY,
  reporter_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason text NOT NULL,
  context jsonb,
  status text NOT NULL DEFAULT 'open',
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Community council. The election held during term N chooses the chair of term N+1.
CREATE TABLE council_terms (
  id serial PRIMARY KEY,
  starts_at timestamptz NOT NULL UNIQUE,
  ends_at timestamptz NOT NULL,
  chair_id uuid REFERENCES users(id) ON DELETE SET NULL,
  policy text NOT NULL DEFAULT 'status_quo'
);

CREATE TABLE council_candidates (
  term_id int NOT NULL REFERENCES council_terms(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  slogan text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (term_id, user_id)
);

CREATE TABLE council_votes (
  term_id int NOT NULL,
  voter_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  candidate_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (term_id, voter_id),
  FOREIGN KEY (term_id, candidate_id) REFERENCES council_candidates(term_id, user_id) ON DELETE CASCADE
);
