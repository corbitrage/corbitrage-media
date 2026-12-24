-- Corbitrage investor authentication schema — SOURCE REFERENCE ONLY.
-- Do not apply to production. Apply only to a separately provisioned staging D1
-- database after explicit approval and a reviewed migration plan.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS investor_users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  email_normalized TEXT NOT NULL UNIQUE,
  email_verified_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  closed_at TEXT
);

CREATE TABLE IF NOT EXISTS investor_magic_link_challenges (
  id TEXT PRIMARY KEY,
  email_normalized TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  purpose TEXT NOT NULL CHECK (purpose = 'sign_in'),
  redirect_path TEXT NOT NULL DEFAULT '/',
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  consumed_at TEXT,
  invalidated_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_magic_challenge_email_created
  ON investor_magic_link_challenges(email_normalized, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_magic_challenge_expiry
  ON investor_magic_link_challenges(expires_at);

CREATE TABLE IF NOT EXISTS investor_sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES investor_users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  last_seen_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_investor_sessions_user
  ON investor_sessions(user_id, expires_at);
CREATE INDEX IF NOT EXISTS idx_investor_sessions_expiry
  ON investor_sessions(expires_at);

-- One row per privacy-preserving rate-limit bucket. bucket_hash must be a
-- server-side HMAC/digest; never store raw email addresses or IP addresses here.
CREATE TABLE IF NOT EXISTS investor_auth_rate_limits (
  bucket_hash TEXT PRIMARY KEY,
  window_started_at TEXT NOT NULL,
  request_count INTEGER NOT NULL CHECK (request_count >= 0),
  last_requested_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_auth_rate_limits_expiry
  ON investor_auth_rate_limits(expires_at);

CREATE TABLE IF NOT EXISTS investor_workspace_items (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES investor_users(id) ON DELETE CASCADE,
  item_type TEXT NOT NULL CHECK (item_type IN ('scheme', 'comparison', 'goal', 'note')),
  title TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_workspace_items_owner_updated
  ON investor_workspace_items(user_id, updated_at DESC);

-- Operational retention: expired challenges, expired/revoked sessions and
-- elapsed rate-limit rows should be purged by a reviewed maintenance process.
-- Do not add a scheduled job or enable any route as part of this source file.
