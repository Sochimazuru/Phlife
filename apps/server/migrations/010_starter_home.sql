-- Starter home: when a player's starter amenities (gas cooker, toilet, basin, table and chair) were placed.
-- Additive; null means not yet given (existing players get them the next time their home loads).
ALTER TABLE characters ADD COLUMN IF NOT EXISTS starter_kit_at timestamptz;
