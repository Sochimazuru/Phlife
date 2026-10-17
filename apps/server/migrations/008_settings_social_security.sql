-- Player settings, friends and direct messages, transaction PINs, public problem/security reports and
-- in-game ad campaigns. Additive only: no existing row is changed except that current admins are given
-- access to security-sensitive reports.

-- Settings that the server enforces (who may message you, whether your home is listed, who may visit) plus
-- interface preferences that follow the account across devices (theme, graphics, camera, wallpaper).
CREATE TABLE IF NOT EXISTS user_settings (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  dm_policy text NOT NULL DEFAULT 'everyone' CHECK (dm_policy IN ('everyone', 'friends')),
  home_listed boolean NOT NULL DEFAULT false,
  visitors text NOT NULL DEFAULT 'friends' CHECK (visitors IN ('nobody', 'friends', 'everyone')),
  notify jsonb NOT NULL DEFAULT '{}'::jsonb,
  prefs jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Friends: one row per pair, stored with user_a < user_b so a pair can only exist once.
CREATE TABLE IF NOT EXISTS friendships (
  user_a uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_b uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  requested_by uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted')),
  created_at timestamptz NOT NULL DEFAULT now(),
  accepted_at timestamptz,
  PRIMARY KEY (user_a, user_b),
  CHECK (user_a < user_b),
  CHECK (requested_by = user_a OR requested_by = user_b)
);
CREATE INDEX IF NOT EXISTS friendships_b ON friendships (user_b);

-- Direct messages between two players. Filtered and rate-limited on the server; blocked pairs and the
-- recipient's "who can message me" setting are checked on every send.
CREATE TABLE IF NOT EXISTS direct_messages (
  id bigserial PRIMARY KEY,
  sender_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recipient_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body text NOT NULL CHECK (length(body) BETWEEN 1 AND 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz,
  CHECK (sender_id <> recipient_id)
);
CREATE INDEX IF NOT EXISTS dm_pair ON direct_messages (sender_id, recipient_id, created_at DESC);
CREATE INDEX IF NOT EXISTS dm_inbox ON direct_messages (recipient_id, created_at DESC);

-- Optional in-game wallet PIN (scrypt hash only), with failed-attempt lockout.
ALTER TABLE users ADD COLUMN IF NOT EXISTS pin_hash text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS pin_failures int NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS pin_locked_until timestamptz;
-- Admins who may read security-sensitive public reports.
ALTER TABLE users ADD COLUMN IF NOT EXISTS security_access boolean NOT NULL DEFAULT false;
UPDATE users SET security_access = true WHERE role = 'admin' AND security_access = false;

-- Public problem and security reports (no account needed). Never shown publicly; security reports are only
-- readable by admins with security_access. The submitter's IP is kept only as a salted hash for abuse limits.
CREATE TABLE IF NOT EXISTS public_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference text NOT NULL UNIQUE,
  category text NOT NULL CHECK (category IN ('security', 'cheating', 'money', 'account', 'bug', 'other')),
  security boolean NOT NULL DEFAULT false,
  title text NOT NULL CHECK (length(title) BETWEEN 4 AND 120),
  description text NOT NULL CHECK (length(description) BETWEEN 10 AND 4000),
  steps text CHECK (steps IS NULL OR length(steps) <= 4000),
  username text CHECK (username IS NULL OR length(username) <= 40),
  contact_email text CHECK (contact_email IS NULL OR length(contact_email) <= 254),
  device text CHECK (device IS NULL OR length(device) <= 300),
  reporter_id uuid REFERENCES users(id) ON DELETE SET NULL,
  ip_hash text,
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'triaged', 'resolved', 'dismissed')),
  admin_note text CHECK (admin_note IS NULL OR length(admin_note) <= 1000),
  reviewed_by uuid REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS public_reports_recent ON public_reports (created_at DESC);
CREATE INDEX IF NOT EXISTS public_reports_ip ON public_reports (ip_hash, created_at DESC);

-- In-game billboard campaigns paid with game money. Text-only creatives; a link is optional, https-only and
-- reviewed. Nothing here is real advertising or real billing.
CREATE TABLE IF NOT EXISTS ad_campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  request_id text NOT NULL,
  board int NOT NULL CHECK (board >= 0),
  title text NOT NULL CHECK (length(title) BETWEEN 2 AND 28),
  line text NOT NULL CHECK (length(line) BETWEEN 2 AND 60),
  colour text NOT NULL,
  url text CHECK (url IS NULL OR length(url) <= 200),
  days int NOT NULL CHECK (days BETWEEN 1 AND 7),
  cost bigint NOT NULL CHECK (cost > 0),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled')),
  review_note text CHECK (review_note IS NULL OR length(review_note) <= 300),
  starts_at timestamptz,
  ends_at timestamptz,
  reviewed_by uuid REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, request_id)
);
CREATE INDEX IF NOT EXISTS ad_campaigns_board ON ad_campaigns (board, status, ends_at);

ALTER TABLE user_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE friendships ENABLE ROW LEVEL SECURITY;
ALTER TABLE direct_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE ad_campaigns ENABLE ROW LEVEL SECURITY;
