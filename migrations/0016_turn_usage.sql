-- Cazoodle schema, version 16: monthly Cloudflare Realtime TURN usage, cached from the GraphQL
-- Analytics API. One row per UTC month; voice is switched off once egress passes the cap.

CREATE TABLE turn_usage (
  -- UTC month, 'YYYY-MM'.
  month TEXT PRIMARY KEY,
  egress_bytes INTEGER NOT NULL DEFAULT 0,
  -- Last time one Worker claimed a refresh (ms); others read the cached value until it is old.
  checked_at INTEGER NOT NULL
) WITHOUT ROWID;
