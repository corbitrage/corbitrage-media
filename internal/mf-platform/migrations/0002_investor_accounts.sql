-- Corbitrage investor accounts — proposed D1 migration 0002.
-- Apply only to an isolated staging D1 database after security/legal review.
-- Never apply to production as part of this change.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS user_account (
  user_id TEXT PRIMARY KEY,
  phone_e164 TEXT NOT NULL UNIQUE,
  account_status TEXT NOT NULL DEFAULT 'active'
    CHECK (account_status IN ('active','locked','closed')),
  phone_verified_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_login_at TEXT
);

CREATE TABLE IF NOT EXISTS auth_otp_challenge (
  challenge_id TEXT PRIMARY KEY,
  phone_e164 TEXT NOT NULL,
  purpose TEXT NOT NULL CHECK (purpose IN ('login','register')),
  delivery_channel TEXT NOT NULL DEFAULT 'whatsapp'
    CHECK (delivery_channel IN ('whatsapp','sms')),
  code_hash TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
  consumed_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  provider_message_id TEXT,
  delivery_status TEXT NOT NULL DEFAULT 'queued'
    CHECK (delivery_status IN ('queued','sent','delivered','failed','expired')),
  delivered_at TEXT,
  request_ip_hash TEXT,
  request_fingerprint_hash TEXT
);

CREATE TABLE IF NOT EXISTS auth_rate_limit (
  bucket_key TEXT PRIMARY KEY,
  window_started_at TEXT NOT NULL,
  request_count INTEGER NOT NULL DEFAULT 0 CHECK (request_count >= 0),
  blocked_until TEXT
);

CREATE TABLE IF NOT EXISTS auth_session (
  session_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES user_account(user_id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  revoked_at TEXT,
  user_agent_hash TEXT
);

CREATE TABLE IF NOT EXISTS saved_workspace_item (
  item_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES user_account(user_id) ON DELETE CASCADE,
  item_type TEXT NOT NULL CHECK (item_type IN ('scheme','comparison','goal','note')),
  item_key TEXT NOT NULL,
  item_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(user_id, item_type, item_key)
);

CREATE TABLE IF NOT EXISTS user_preference (
  user_id TEXT PRIMARY KEY REFERENCES user_account(user_id) ON DELETE CASCADE,
  language_code TEXT,
  preferred_currency TEXT NOT NULL DEFAULT 'INR',
  preferences_json TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_otp_phone_created
  ON auth_otp_challenge(phone_e164, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_otp_expiry
  ON auth_otp_challenge(expires_at);
CREATE INDEX IF NOT EXISTS idx_session_user_expiry
  ON auth_session(user_id, expires_at);
CREATE INDEX IF NOT EXISTS idx_session_expiry
  ON auth_session(expires_at);
CREATE INDEX IF NOT EXISTS idx_saved_items_user_updated
  ON saved_workspace_item(user_id, updated_at DESC);

-- Link the existing private investor profile to the authenticated account.
ALTER TABLE investor_profile ADD COLUMN user_id TEXT REFERENCES user_account(user_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_investor_profile_user
  ON investor_profile(user_id) WHERE user_id IS NOT NULL;
