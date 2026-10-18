-- PHLife is 18+ (owner decision, 18 Oct 2026): when a player confirmed they are 18 or older at sign-up.
-- Additive; existing accounts keep null (they signed up before the rule).
ALTER TABLE users ADD COLUMN IF NOT EXISTS adult_confirmed_at timestamptz;
