-- Cazoodle schema, version 13: room voice chat (WebRTC peer-to-peer, signalled through D1).
-- Both tables are short-lived: a participant row lives while its owner keeps syncing, a signal
-- (one SDP offer or answer) until its recipient acknowledges it. Rows cascade with rooms and users.

CREATE TABLE voice_participants (
  room_id INTEGER NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  -- Changes on every fresh join: peers rebuild their connection when it changes.
  joined_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  mic_on INTEGER NOT NULL DEFAULT 0 CHECK (mic_on IN (0, 1)),
  PRIMARY KEY (room_id, user_id)
) WITHOUT ROWID;
CREATE INDEX idx_voice_participants_user ON voice_participants(user_id);
CREATE INDEX idx_voice_participants_seen ON voice_participants(last_seen_at);

CREATE TABLE voice_signals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  room_id INTEGER NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  from_user INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  to_user INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('offer', 'answer')),
  sdp TEXT NOT NULL CHECK (length(sdp) BETWEEN 1 AND 12000),
  -- The ICE ufrag of the offer this signal belongs to: an answer to a replaced offer is ignored.
  ref TEXT NOT NULL CHECK (length(ref) <= 256),
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_voice_signals_to ON voice_signals(room_id, to_user, id);
CREATE INDEX idx_voice_signals_from ON voice_signals(from_user);
CREATE INDEX idx_voice_signals_created ON voice_signals(created_at);
