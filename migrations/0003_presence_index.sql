-- Cazoodle schema, version 3: performance.
-- The presence poll (every client, every 20 s) selects `WHERE last_seen_at > ? ORDER BY last_seen_at DESC LIMIT 100`
-- on users. Without this index that is a full table scan plus a sort on every poll; with it the 100 most
-- recently seen users are the last 100 index entries.
CREATE INDEX idx_users_last_seen ON users(last_seen_at);
