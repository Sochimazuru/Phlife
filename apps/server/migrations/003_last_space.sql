-- Where the player was when they left: 'home' (their own home interior) or 'city' (pos_x/pos_y).
-- New characters have NULL and start at home. Additive; existing rows keep their city position.
ALTER TABLE characters ADD COLUMN IF NOT EXISTS last_space text
