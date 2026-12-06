PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  uid TEXT PRIMARY KEY,
  email TEXT NOT NULL DEFAULT '',
  display_name TEXT NOT NULL DEFAULT '',
  is_anonymous INTEGER NOT NULL DEFAULT 1 CHECK (is_anonymous IN (0,1)),
  approved INTEGER NOT NULL DEFAULT 0 CHECK (approved IN (0,1)),
  trial_started_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  uid TEXT NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_uid_idx ON sessions(uid);
CREATE INDEX IF NOT EXISTS sessions_expiry_idx ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS access_requests (
  uid TEXT PRIMARY KEY REFERENCES users(uid) ON DELETE CASCADE,
  email TEXT NOT NULL,
  display_name TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',
  approved INTEGER NOT NULL DEFAULT 0 CHECK (approved IN (0,1)),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS snapshots (
  uid TEXT PRIMARY KEY REFERENCES users(uid) ON DELETE CASCADE,
  updated_at INTEGER NOT NULL,
  encoding TEXT NOT NULL DEFAULT 'json',
  part_count INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS snapshot_parts (
  uid TEXT NOT NULL REFERENCES snapshots(uid) ON DELETE CASCADE,
  part_index INTEGER NOT NULL,
  content TEXT NOT NULL,
  PRIMARY KEY (uid, part_index)
);

