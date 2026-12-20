-- Additive only. Existing snapshots and sessions are untouched.
CREATE TABLE IF NOT EXISTS assistant_requests (
  uid TEXT NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
  workspace TEXT NOT NULL,
  request_id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  proof TEXT NOT NULL,
  nonce TEXT NOT NULL,
  created INTEGER NOT NULL,
  PRIMARY KEY(uid,request_id)
);
CREATE TABLE IF NOT EXISTS assistant_receipts (
  uid TEXT NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
  workspace TEXT NOT NULL,
  request_id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  actions TEXT NOT NULL,
  created INTEGER NOT NULL,
  guard INTEGER NOT NULL CHECK(guard=1),
  PRIMARY KEY(uid,request_id)
);
CREATE INDEX IF NOT EXISTS assistant_history ON assistant_receipts(uid,workspace,created);
CREATE TABLE IF NOT EXISTS assistant_usage (
  uid TEXT NOT NULL, day TEXT NOT NULL, calls INTEGER NOT NULL DEFAULT 0,
  tokens INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(uid,day)
);
CREATE TABLE IF NOT EXISTS assistant_write_guard (uid TEXT PRIMARY KEY, valid INTEGER NOT NULL CHECK(valid=1));
