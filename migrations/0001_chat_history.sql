-- Nexa One AI: private conversation storage. User identity comes only from verified Firebase ID tokens.
CREATE TABLE IF NOT EXISTS conversations (
  user_uid TEXT NOT NULL,
  id TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT 'Nuevo chat',
  pinned INTEGER NOT NULL DEFAULT 0 CHECK (pinned IN (0, 1)),
  messages_json TEXT NOT NULL DEFAULT '[]',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_uid, id)
);
CREATE INDEX IF NOT EXISTS idx_conversations_user_updated
  ON conversations (user_uid, pinned DESC, updated_at DESC);
