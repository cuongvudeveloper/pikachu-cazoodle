-- Cazoodle schema, version 1. Cloudflare D1 (SQLite). All times are INTEGER epoch milliseconds.
-- D1 enforces foreign keys, so every reference below has an explicit ON DELETE rule.
--
-- Deletion policy
--   * Deleting a user CASCADEs to: sessions, room_members, chat_messages, user_game_stats and
--     match_participants. The finished match rows stay (the other participants keep their history);
--     a match that ends up without any participant is removed by the application in the same
--     account-deletion request. This means a deleted account leaves no personal data behind.
--   * rooms.owner_id is SET NULL (the application reassigns ownership of live rooms).
--   * Deleting a room CASCADEs to room_members and chat_messages; matches.room_id is SET NULL so the
--     recorded history survives (matches.room_name is a snapshot for display).

CREATE TABLE games (
  id TEXT PRIMARY KEY
) WITHOUT ROWID;

INSERT INTO games (id) VALUES ('pikachu'), ('ludo');

CREATE TABLE users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE CHECK (length(username) BETWEEN 3 AND 24),
  -- NFKC + lowercase form of username: "Bob" and "bob" (and look-alikes) collide.
  username_key TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL CHECK (length(display_name) BETWEEN 1 AND 30),
  -- 'pbkdf2$<iterations>$<salt hex>$<hash hex>'
  password_hash TEXT NOT NULL CHECK (password_hash LIKE 'pbkdf2$%'),
  avatar_color TEXT NOT NULL DEFAULT '#c2410c' CHECK (length(avatar_color) = 7 AND avatar_color LIKE '#%'),
  bio TEXT NOT NULL DEFAULT '' CHECK (length(bio) <= 500),
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER
);

CREATE TABLE sessions (
  -- SHA-256 (hex) of the cookie token; the token itself is never stored.
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  last_used_at INTEGER NOT NULL,
  user_agent TEXT
) WITHOUT ROWID;
CREATE INDEX idx_sessions_user ON sessions(user_id);
CREATE INDEX idx_sessions_expires ON sessions(expires_at);

CREATE TABLE rooms (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  game_id TEXT NOT NULL REFERENCES games(id),
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 60),  -- app limit 40, +' #<id>' for quick play
  password_hash TEXT,
  owner_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'playing', 'finished')),
  duration_minutes INTEGER NOT NULL CHECK (duration_minutes BETWEEN 1 AND 180),
  settings_json TEXT NOT NULL DEFAULT '{}',
  is_quickplay INTEGER NOT NULL DEFAULT 0 CHECK (is_quickplay IN (0, 1)),
  -- Server-only data (Pikachu: seed + boards). NEVER serialized to clients except via /enter.
  secret_json TEXT,
  -- Public authoritative state (Ludo), optimistic concurrency through state_version.
  game_state_json TEXT,
  state_version INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  started_at INTEGER,
  ended_at INTEGER,
  -- Set (in the same batch as the match insert) once the finished room has been settled into
  -- matches/stats. NULL on a finished room = still to record.
  recorded_at INTEGER,
  CHECK (status = 'waiting' OR started_at IS NOT NULL),
  CHECK (recorded_at IS NULL OR status = 'finished')
);
-- Room list by status (and game), newest first.
CREATE INDEX idx_rooms_status_game ON rooms(status, game_id, id DESC);
CREATE INDEX idx_rooms_status_id ON rooms(status, id DESC);
-- Quick play candidates.
CREATE INDEX idx_rooms_quick ON rooms(game_id, status, is_quickplay);
-- Sweeps: running rooms (clock), finished rooms still to record, and recorded rooms past retention.
CREATE INDEX idx_rooms_running ON rooms(started_at) WHERE status = 'playing';
CREATE INDEX idx_rooms_unrecorded ON rooms(ended_at) WHERE status = 'finished' AND recorded_at IS NULL;
CREATE INDEX idx_rooms_retention ON rooms(ended_at) WHERE status = 'finished' AND recorded_at IS NOT NULL;
CREATE INDEX idx_rooms_owner ON rooms(owner_id);

CREATE TABLE room_members (
  room_id INTEGER NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'player' CHECK (role IN ('player', 'spectator')),
  state TEXT NOT NULL DEFAULT 'ready' CHECK (state IN ('ready', 'playing', 'eliminated')),
  -- Cosmetic pick made in the waiting room (e.g. a Ludo character id).
  choice TEXT,
  progress_json TEXT CHECK (progress_json IS NULL OR length(progress_json) <= 20000),
  joined_at INTEGER NOT NULL,
  -- Heartbeat (sync, progress).
  last_seen_at INTEGER NOT NULL,
  last_progress_at INTEGER,
  -- First entry into a client-authoritative match.
  entered_at INTEGER,
  PRIMARY KEY (room_id, user_id)
) WITHOUT ROWID;
CREATE INDEX idx_members_user ON room_members(user_id, joined_at DESC);
CREATE INDEX idx_members_room_order ON room_members(room_id, joined_at, user_id);

CREATE TABLE chat_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  room_id INTEGER NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  text TEXT NOT NULL CHECK (length(text) BETWEEN 1 AND 300),
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_chat_room ON chat_messages(room_id, id);
CREATE INDEX idx_chat_user ON chat_messages(user_id);
CREATE INDEX idx_chat_pacing ON chat_messages(room_id, user_id, created_at);

CREATE TABLE matches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  game_id TEXT NOT NULL REFERENCES games(id),
  -- UNIQUE makes recording a room idempotent (several NULLs are allowed for solo matches).
  room_id INTEGER UNIQUE REFERENCES rooms(id) ON DELETE SET NULL,
  room_name TEXT,
  mode TEXT NOT NULL CHECK (mode IN ('room', 'solo')),
  ranked INTEGER NOT NULL DEFAULT 0 CHECK (ranked IN (0, 1)),
  settings_json TEXT NOT NULL DEFAULT '{}',
  started_at INTEGER NOT NULL,
  ended_at INTEGER NOT NULL,
  duration_seconds INTEGER NOT NULL CHECK (duration_seconds >= 0)
);
CREATE INDEX idx_matches_game_ended ON matches(game_id, ended_at DESC);
CREATE INDEX idx_matches_ended ON matches(ended_at);

CREATE TABLE match_participants (
  match_id INTEGER NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  -- Denormalised from matches so history and the weekly leaderboard are single-index scans.
  game_id TEXT NOT NULL REFERENCES games(id),
  ranked INTEGER NOT NULL DEFAULT 0 CHECK (ranked IN (0, 1)),
  ended_at INTEGER NOT NULL,
  placement INTEGER NOT NULL CHECK (placement >= 1),
  score INTEGER NOT NULL DEFAULT 0,
  eliminated INTEGER NOT NULL DEFAULT 0 CHECK (eliminated IN (0, 1)),
  -- Sole first place against at least one opponent (feeds the weekly board's win count).
  win INTEGER NOT NULL DEFAULT 0 CHECK (win IN (0, 1)),
  rating_before INTEGER NOT NULL DEFAULT 1000,
  rating_after INTEGER NOT NULL DEFAULT 1000,
  details_json TEXT NOT NULL DEFAULT '{}',
  PRIMARY KEY (match_id, user_id)
) WITHOUT ROWID;
-- A user's history, newest first, optionally per game.
CREATE INDEX idx_participants_user ON match_participants(user_id, ended_at DESC, match_id DESC);
CREATE INDEX idx_participants_user_game ON match_participants(user_id, game_id, ended_at DESC, match_id DESC);
-- Weekly leaderboard: ranked matches of one game after a timestamp.
CREATE INDEX idx_participants_week ON match_participants(game_id, ranked, ended_at);

CREATE TABLE user_game_stats (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  game_id TEXT NOT NULL REFERENCES games(id),
  played INTEGER NOT NULL DEFAULT 0,
  wins INTEGER NOT NULL DEFAULT 0,
  ranked_played INTEGER NOT NULL DEFAULT 0,
  best_score INTEGER NOT NULL DEFAULT 0,
  total_score INTEGER NOT NULL DEFAULT 0,
  rating INTEGER NOT NULL DEFAULT 1000,
  total_seconds INTEGER NOT NULL DEFAULT 0,
  last_played_at INTEGER,
  PRIMARY KEY (user_id, game_id)
) WITHOUT ROWID;
-- All-time leaderboard: ranked players of one game (sorted in memory, the set is small).
CREATE INDEX idx_stats_ranked ON user_game_stats(game_id) WHERE ranked_played > 0;

CREATE TABLE rate_limits (
  key TEXT NOT NULL,
  ts INTEGER NOT NULL
);
CREATE INDEX idx_rate_limits_key_ts ON rate_limits(key, ts);
CREATE INDEX idx_rate_limits_ts ON rate_limits(ts);
