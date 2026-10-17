-- Accounts: private email (recovery/ownership), password reset tokens, protection/test tags and soft
-- deletion; community paid tasks with escrow. Additive only: existing accounts keep working without an email.

ALTER TABLE users ADD COLUMN IF NOT EXISTS email text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified_at timestamptz;
-- Owner accounts (the demo account, admins) that cleanup tooling must never touch.
ALTER TABLE users ADD COLUMN IF NOT EXISTS protected boolean NOT NULL DEFAULT false;
-- Explicit test-account tag (set by the admin CLI; never by a client).
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_test boolean NOT NULL DEFAULT false;
-- Soft deletion: the row (and its ledger history) stays for accounting; credentials and email are wiped.
ALTER TABLE users ADD COLUMN IF NOT EXISTS deleted_at timestamptz;
CREATE UNIQUE INDEX IF NOT EXISTS users_email_lower ON users (lower(email)) WHERE email IS NOT NULL;

UPDATE users SET protected = true WHERE lower(username) = 'demo' OR role = 'admin';

-- One-time password reset tokens (only the SHA-256 of the token is stored).
CREATE TABLE IF NOT EXISTS password_resets (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  used_at timestamptz
);
CREATE INDEX IF NOT EXISTS password_resets_user ON password_resets (user_id, created_at DESC);

-- Community tasks: a player posts paid work; the reward is held (escrow) from the poster's balance when
-- the task is published and released exactly once (ledger refs make every money step idempotent).
CREATE TABLE IF NOT EXISTS tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  poster_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text NOT NULL,
  category text NOT NULL,
  reward bigint NOT NULL CHECK (reward > 0),
  status text NOT NULL CHECK (status IN ('open', 'assigned', 'submitted', 'completed', 'cancelled')),
  escrow text NOT NULL DEFAULT 'held' CHECK (escrow IN ('held', 'paid', 'refunded')),
  worker_id uuid REFERENCES users(id) ON DELETE SET NULL,
  submission text,
  review_note text,
  revisions int NOT NULL DEFAULT 0,
  deadline timestamptz NOT NULL,
  review_by timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  assigned_at timestamptz,
  submitted_at timestamptz,
  completed_at timestamptz,
  cancelled_at timestamptz,
  CHECK (worker_id IS NULL OR worker_id <> poster_id)
);
CREATE INDEX IF NOT EXISTS tasks_status ON tasks (status, created_at DESC);
CREATE INDEX IF NOT EXISTS tasks_poster ON tasks (poster_id, created_at DESC);
CREATE INDEX IF NOT EXISTS tasks_worker ON tasks (worker_id, created_at DESC);

CREATE TABLE IF NOT EXISTS task_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id uuid NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  applicant_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  note text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected', 'withdrawn')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (task_id, applicant_id)
);
CREATE INDEX IF NOT EXISTS task_applications_applicant ON task_applications (applicant_id, created_at DESC);

-- Login lookups by email and session housekeeping.
CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions (expires_at);
