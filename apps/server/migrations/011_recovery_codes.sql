-- One-time account recovery codes for accounts that deliberately have no email (operator-created). Only a
-- scrypt hash of each code is stored; a code works once. Additive only.
CREATE TABLE IF NOT EXISTS account_recovery_codes (
  id bigserial PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  used_at timestamptz
);
CREATE INDEX IF NOT EXISTS recovery_codes_user ON account_recovery_codes (user_id) WHERE used_at IS NULL;
ALTER TABLE account_recovery_codes ENABLE ROW LEVEL SECURITY;
