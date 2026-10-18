-- Notifications: one row per genuine event a player should hear about (money received, a friend request,
-- new messages, a shift paid, a Cityboy reward, an arrival). Written inside the same transaction as the
-- event itself, so a failed or rolled-back action never leaves a notification behind. Additive only.
CREATE TABLE IF NOT EXISTS notifications (
  id bigserial PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  -- money | social | messages | jobs | games | trips | system (matches the notification settings)
  category text NOT NULL,
  kind text NOT NULL,
  title text NOT NULL,
  body text NOT NULL DEFAULT '',
  -- Where it opens: an app id plus optional detail (a conversation, a receipt).
  link jsonb,
  -- The amount for money notifications (always the ledger amount), null otherwise.
  amount bigint,
  -- One notification per underlying event: a retried request can't create a second one.
  dedupe_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz,
  UNIQUE (user_id, dedupe_key)
);
CREATE INDEX IF NOT EXISTS notifications_inbox ON notifications (user_id, id DESC);
CREATE INDEX IF NOT EXISTS notifications_unread ON notifications (user_id) WHERE read_at IS NULL;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
