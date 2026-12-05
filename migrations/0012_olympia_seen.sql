-- Cazoodle schema, version 12: which Olympia questions a user has seen, so later matches avoid them.
-- One row per user and question, refreshed on every sighting. Sightings stop counting after the
-- cooldown (SEEN_COOLDOWN_MS in src/worker/db/olympia.ts) and the sweep then deletes them. Deleting
-- an account (or a question) deletes its rows.
CREATE TABLE olympia_seen (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  question_id INTEGER NOT NULL REFERENCES olympia_questions(id) ON DELETE CASCADE,
  seen_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, question_id)
) WITHOUT ROWID;
-- Clean-up of expired sightings.
CREATE INDEX idx_olympia_seen_at ON olympia_seen (seen_at);
