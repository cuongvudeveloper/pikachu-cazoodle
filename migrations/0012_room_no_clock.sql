-- Cazoodle schema, version 12: rooms without a clock ("Không giới hạn").
-- duration_minutes keeps its 1..180 CHECK; rebuilding the table to allow 0 would cascade-delete the
-- members, chat and matches rows that reference rooms. A flag column is added instead and the API
-- reports such a room as durationMinutes = 0.
ALTER TABLE rooms ADD COLUMN no_clock INTEGER NOT NULL DEFAULT 0 CHECK (no_clock IN (0, 1));
