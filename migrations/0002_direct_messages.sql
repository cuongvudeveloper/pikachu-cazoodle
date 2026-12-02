-- Cazoodle schema, version 2: private 1-to-1 messages.
-- Deleting a user CASCADEs to every message they sent or received and to their read markers.

CREATE TABLE direct_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recipient_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  text TEXT NOT NULL CHECK (length(text) BETWEEN 1 AND 300),
  created_at INTEGER NOT NULL,
  CHECK (sender_id != recipient_id)
);
-- One direction of a conversation (thread reads, retention), and the unread count per recipient.
CREATE INDEX idx_dm_pair ON direct_messages(sender_id, recipient_id, id);
CREATE INDEX idx_dm_recipient ON direct_messages(recipient_id, sender_id, id);
-- Sender pacing window.
CREATE INDEX idx_dm_pacing ON direct_messages(sender_id, created_at);

-- How far a user has read the messages a peer sent them, plus the running unread count (incremented on
-- send, recomputed on read and prune) so the presence poll reads one small row per peer.
CREATE TABLE dm_reads (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  peer_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  last_read_id INTEGER NOT NULL DEFAULT 0,
  unread INTEGER NOT NULL DEFAULT 0 CHECK (unread >= 0),
  PRIMARY KEY (user_id, peer_id)
) WITHOUT ROWID;
