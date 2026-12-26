-- Add optional contact phone details to the dedicated authentication database only.
-- A number entered by the user is unverified until a separate verification flow is implemented.
ALTER TABLE auth_users ADD COLUMN phone_number TEXT;
ALTER TABLE auth_users ADD COLUMN phone_verified INTEGER NOT NULL DEFAULT 0 CHECK (phone_verified IN (0, 1));
ALTER TABLE auth_users ADD COLUMN phone_updated_at INTEGER;
ALTER TABLE auth_users ADD COLUMN phone_consent_at INTEGER;
