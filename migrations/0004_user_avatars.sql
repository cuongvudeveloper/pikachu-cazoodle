-- Cazoodle schema, version 4: uploaded profile pictures.
-- The image bytes live in their own table so `SELECT * FROM users` and every user join stay small.
-- `users.avatar_updated_at` is NULL when the user has no picture; otherwise it is the upload time,
-- used as the cache-busting version in the picture URL (/api/avatars/<id>?v=<avatar_updated_at>).
ALTER TABLE users ADD COLUMN avatar_updated_at INTEGER;

CREATE TABLE user_avatars (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  mime TEXT NOT NULL CHECK (mime IN ('image/webp', 'image/jpeg', 'image/png')),
  data BLOB NOT NULL CHECK (length(data) BETWEEN 1 AND 40960),
  updated_at INTEGER NOT NULL
);
