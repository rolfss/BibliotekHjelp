CREATE TABLE IF NOT EXISTS auth_accounts (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  must_change INTEGER NOT NULL DEFAULT 0,
  credential_version INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS auth_bootstrap (
  singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
  account_id TEXT NOT NULL REFERENCES auth_accounts(id)
);

CREATE TABLE IF NOT EXISTS auth_memberships (
  account_id TEXT NOT NULL REFERENCES auth_accounts(id) ON DELETE CASCADE,
  library TEXT NOT NULL,
  PRIMARY KEY(account_id, library)
);
CREATE INDEX IF NOT EXISTS auth_memberships_library ON auth_memberships(library);

CREATE TABLE IF NOT EXISTS auth_sessions (
  token_hash TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES auth_accounts(id) ON DELETE CASCADE,
  credential_version INTEGER NOT NULL,
  expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS auth_sessions_expires ON auth_sessions(expires);
CREATE INDEX IF NOT EXISTS auth_sessions_account ON auth_sessions(account_id);

CREATE TABLE IF NOT EXISTS auth_challenges (
  token_hash TEXT PRIMARY KEY,
  purpose TEXT NOT NULL CHECK(purpose IN ('verify','reset','bootstrap')),
  email TEXT NOT NULL,
  registration_hash TEXT,
  credential_version INTEGER,
  expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS auth_challenges_expires ON auth_challenges(expires);
CREATE INDEX IF NOT EXISTS auth_challenges_recipient ON auth_challenges(email, purpose);

CREATE TABLE IF NOT EXISTS auth_rate_salts (
  day INTEGER PRIMARY KEY,
  salt TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS auth_limits (
  bucket_key TEXT PRIMARY KEY,
  hits INTEGER NOT NULL,
  expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS auth_limits_expires ON auth_limits(expires);
