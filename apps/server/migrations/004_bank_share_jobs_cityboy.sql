-- Bank transfers (receipts + idempotency), location sharing links, player companies/vacancies/applications
-- and CVs, and Cityboy runs. Additive only.

CREATE TABLE IF NOT EXISTS transfers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  from_user uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  to_user uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount bigint NOT NULL CHECK (amount > 0),
  fee bigint NOT NULL DEFAULT 0 CHECK (fee >= 0),
  note text,
  request_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (from_user, request_id),
  CHECK (from_user <> to_user)
);
CREATE INDEX IF NOT EXISTS transfers_from ON transfers (from_user, created_at DESC);
CREATE INDEX IF NOT EXISTS transfers_to ON transfers (to_user, created_at DESC);

-- A shared place or a one-off snapshot of the sender's position. token is random and unguessable.
CREATE TABLE IF NOT EXISTS location_shares (
  token text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('place', 'position')),
  place_id text,
  x real,
  z real,
  label text NOT NULL,
  message text,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS location_shares_user ON location_shares (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS companies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  category text NOT NULL,
  description text NOT NULL,
  venue_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS companies_name_lower ON companies (lower(name));
CREATE INDEX IF NOT EXISTS companies_owner ON companies (owner_id);

CREATE TABLE IF NOT EXISTS vacancies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text NOT NULL,
  requirements text NOT NULL,
  employment text NOT NULL CHECK (employment IN ('full_time', 'part_time', 'gig')),
  pay bigint NOT NULL CHECK (pay >= 0 AND pay <= 20000),
  status text NOT NULL CHECK (status IN ('open', 'closed')),
  deadline timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS vacancies_company ON vacancies (company_id);
CREATE INDEX IF NOT EXISTS vacancies_open ON vacancies (status, deadline);

-- One structured CV per player (in-game details only).
CREATE TABLE IF NOT EXISTS cvs (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  headline text NOT NULL,
  about text NOT NULL,
  education jsonb NOT NULL DEFAULT '[]'::jsonb,
  experience jsonb NOT NULL DEFAULT '[]'::jsonb,
  goals text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- An application carries a snapshot of the CV the applicant chose to share (and their earned skills).
CREATE TABLE IF NOT EXISTS applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vacancy_id uuid NOT NULL REFERENCES vacancies(id) ON DELETE CASCADE,
  applicant_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  cover text NOT NULL,
  cv jsonb NOT NULL,
  status text NOT NULL CHECK (status IN ('submitted', 'shortlisted', 'rejected', 'accepted', 'withdrawn')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (vacancy_id, applicant_id)
);
CREATE INDEX IF NOT EXISTS applications_applicant ON applications (applicant_id, created_at DESC);

-- Accepted applicants work shifts for the company's vacancy (paid by the game, server-calculated).
CREATE TABLE IF NOT EXISTS employments (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  vacancy_id uuid NOT NULL REFERENCES vacancies(id) ON DELETE CASCADE,
  started_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, vacancy_id)
);

-- Cityboy: the server issues a run (seed + start time); results are checked against it once.
CREATE TABLE IF NOT EXISTS cityboy_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  seed int NOT NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  score int,
  distance int,
  coins int,
  reward bigint NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS cityboy_runs_user ON cityboy_runs (user_id, started_at DESC)
