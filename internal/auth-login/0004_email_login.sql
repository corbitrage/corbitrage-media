-- For the existing staging database (created before email sign-in existed). Run once, in order, after 0001-0003.
-- SQLite cannot alter a CHECK constraint, so auth_identities is rebuilt with 'email' allowed.
CREATE TABLE auth_identities_new (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK (provider IN ('google', 'facebook', 'apple', 'email')),
  provider_subject TEXT NOT NULL,
  provider_email TEXT,
  created_at INTEGER NOT NULL,
  UNIQUE(provider, provider_subject),
  UNIQUE(user_id, provider)
);
INSERT INTO auth_identities_new (id, user_id, provider, provider_subject, provider_email, created_at)
  SELECT id, user_id, provider, provider_subject, provider_email, created_at FROM auth_identities;
DROP TABLE auth_identities;
ALTER TABLE auth_identities_new RENAME TO auth_identities;

CREATE TABLE IF NOT EXISTS auth_email_tokens (
  token_hash TEXT PRIMARY KEY,
  email TEXT NOT NULL COLLATE NOCASE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_auth_email_tokens_expiry ON auth_email_tokens(expires_at);
CREATE INDEX IF NOT EXISTS idx_auth_email_tokens_email ON auth_email_tokens(email);
CREATE TABLE IF NOT EXISTS auth_rate_limits (
  key_hash TEXT PRIMARY KEY,
  window_start INTEGER NOT NULL,
  request_count INTEGER NOT NULL
);

-- Remember that the visitor has already seen (and saved or skipped) the optional phone step.
ALTER TABLE auth_users ADD COLUMN phone_prompted_at INTEGER;
