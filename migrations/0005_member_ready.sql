-- Cazoodle schema, version 5: "ready" confirmation in the waiting room.
-- A contestant other than the owner must set is_ready = 1 before the owner can start the match
-- (the owner's start press is their own confirmation). Cleared when the member switches role or
-- the owner changes the room settings, so everyone confirms the rules they will play.
ALTER TABLE room_members ADD COLUMN is_ready INTEGER NOT NULL DEFAULT 0 CHECK (is_ready IN (0, 1));
