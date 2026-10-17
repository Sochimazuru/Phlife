-- City expansion: mood, skills, life paths, property, furniture, rides, flights, jets and test-mode
-- wallet top-up orders. Additive only: existing rows keep their data and get safe defaults.

ALTER TABLE characters ADD COLUMN IF NOT EXISTS mood int NOT NULL DEFAULT 70 CHECK (mood BETWEEN 0 AND 100);
ALTER TABLE characters ADD COLUMN IF NOT EXISTS skills jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE characters ADD COLUMN IF NOT EXISTS followers int NOT NULL DEFAULT 0 CHECK (followers >= 0);
ALTER TABLE characters ADD COLUMN IF NOT EXISTS life_path text;
ALTER TABLE characters ADD COLUMN IF NOT EXISTS onboarding jsonb;
ALTER TABLE characters ADD COLUMN IF NOT EXISTS residence text;
ALTER TABLE characters ADD COLUMN IF NOT EXISTS pos_x real;
ALTER TABLE characters ADD COLUMN IF NOT EXISTS pos_y real;
-- Airport code of the destination scene the player is currently in after a flight (null = in the city).
ALTER TABLE characters ADD COLUMN IF NOT EXISTS away text;

-- One holder per property. kind: own | rent (rent expires at paid_until).
CREATE TABLE IF NOT EXISTS property_holdings (
  property_id text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('own', 'rent')),
  paid_until timestamptz,
  price bigint NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS property_holdings_user ON property_holdings (user_id);

-- Furniture placed in a home. home_key is the property id or 'room' (the housing-block room).
CREATE TABLE IF NOT EXISTS furniture (
  id bigserial PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  home_key text NOT NULL,
  item_id text NOT NULL,
  x real NOT NULL,
  z real NOT NULL,
  rot int NOT NULL DEFAULT 0 CHECK (rot IN (0, 90, 180, 270)),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS furniture_user_home ON furniture (user_id, home_key);

-- Ground rides and helicopter hops. request_id makes "confirm" idempotent per user.
CREATE TABLE IF NOT EXISTS rides (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  request_id text NOT NULL,
  mode text NOT NULL,
  dest text NOT NULL,
  fare bigint NOT NULL CHECK (fare >= 0),
  route jsonb NOT NULL,
  duration_ms int NOT NULL,
  status text NOT NULL CHECK (status IN ('active', 'completed', 'cancelled')),
  started_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz,
  UNIQUE (user_id, request_id)
);
CREATE INDEX IF NOT EXISTS rides_user_status ON rides (user_id, status);

-- Owned private jets.
CREATE TABLE IF NOT EXISTS jets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  model text NOT NULL,
  name text NOT NULL,
  price bigint NOT NULL,
  trips int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS jets_user ON jets (user_id);

-- Airline bookings and private-jet trips.
CREATE TABLE IF NOT EXISTS flight_bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  request_id text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('airline', 'jet')),
  route text NOT NULL,
  cabin text NOT NULL,
  jet_id uuid,
  departs_at timestamptz NOT NULL,
  fare bigint NOT NULL,
  insurance_fee bigint NOT NULL DEFAULT 0,
  status text NOT NULL CHECK (status IN ('booked', 'boarded', 'arrived', 'missed', 'cancelled')),
  boarded_at timestamptz,
  arrived_at timestamptz,
  compensation bigint NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, request_id)
);
CREATE INDEX IF NOT EXISTS flight_bookings_user ON flight_bookings (user_id, created_at DESC);

-- Wallet top-up orders (Flutterwave TEST MODE). No card data is ever stored. tx_ref is random and
-- unguessable; award and amount are copied from the server catalogue when the order is created.
CREATE TABLE IF NOT EXISTS payment_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tx_ref text NOT NULL UNIQUE,
  package_id text NOT NULL,
  amount bigint NOT NULL CHECK (amount > 0),
  currency text NOT NULL,
  award bigint NOT NULL CHECK (award > 0),
  status text NOT NULL CHECK (status IN ('pending', 'paid', 'failed', 'cancelled', 'error')),
  provider_tx_id text,
  failure text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS payment_orders_user ON payment_orders (user_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS payment_orders_provider_tx ON payment_orders (provider_tx_id) WHERE provider_tx_id IS NOT NULL
