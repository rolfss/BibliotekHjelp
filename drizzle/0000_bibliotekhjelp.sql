CREATE TABLE IF NOT EXISTS auth_accounts (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  must_change INTEGER NOT NULL DEFAULT 0,
  credential_version INTEGER NOT NULL DEFAULT 1
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS auth_bootstrap (
  singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
  account_id TEXT NOT NULL REFERENCES auth_accounts(id)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS auth_memberships (
  account_id TEXT NOT NULL REFERENCES auth_accounts(id) ON DELETE CASCADE,
  library TEXT NOT NULL,
  PRIMARY KEY(account_id, library)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS auth_memberships_library ON auth_memberships(library);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS auth_sessions (
  token_hash TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES auth_accounts(id) ON DELETE CASCADE,
  credential_version INTEGER NOT NULL,
  expires INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS auth_sessions_expires ON auth_sessions(expires);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS auth_sessions_account ON auth_sessions(account_id);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS auth_challenges (
  token_hash TEXT PRIMARY KEY,
  purpose TEXT NOT NULL CHECK(purpose IN ('verify','reset','bootstrap')),
  email TEXT NOT NULL,
  registration_hash TEXT,
  credential_version INTEGER,
  expires INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS auth_challenges_expires ON auth_challenges(expires);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS auth_challenges_recipient ON auth_challenges(email, purpose);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS auth_rate_salts (
  day INTEGER PRIMARY KEY,
  salt TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS auth_limits (
  bucket_key TEXT PRIMARY KEY,
  hits INTEGER NOT NULL,
  expires INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS auth_limits_expires ON auth_limits(expires);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS bh_library (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  hours TEXT NOT NULL DEFAULT '',
  hours_url TEXT NOT NULL DEFAULT '',
  contact_url TEXT NOT NULL DEFAULT '',
  website TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  minutes_saved REAL NOT NULL DEFAULT 4 CHECK(minutes_saved BETWEEN 0 AND 120)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS bh_seed (
  library_id TEXT PRIMARY KEY REFERENCES bh_library(id)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS bh_category (
  library_id TEXT NOT NULL REFERENCES bh_library(id),
  id TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  position INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(library_id,id)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS bh_guide (
  library_id TEXT NOT NULL REFERENCES bh_library(id),
  id TEXT NOT NULL,
  draft TEXT NOT NULL CHECK(json_valid(draft)),
  published TEXT CHECK(published IS NULL OR json_valid(published)),
  revision INTEGER NOT NULL DEFAULT 1,
  archived INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(library_id,id)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS bh_version (
  library_id TEXT NOT NULL,
  guide_id TEXT NOT NULL,
  id INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  content TEXT NOT NULL CHECK(json_valid(content)),
  PRIMARY KEY(library_id,guide_id,id),
  FOREIGN KEY(library_id,guide_id) REFERENCES bh_guide(library_id,id)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS bh_media (
  library_id TEXT NOT NULL REFERENCES bh_library(id),
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  mime TEXT NOT NULL,
  object_key TEXT NOT NULL,
  size INTEGER NOT NULL,
  PRIMARY KEY(library_id,id)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS bh_feedback (
  id INTEGER PRIMARY KEY,
  library_id TEXT NOT NULL REFERENCES bh_library(id),
  guide_id TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  kind TEXT NOT NULL,
  outcome TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT '',
  comment TEXT NOT NULL DEFAULT ''
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS bh_feedback_recent ON bh_feedback(library_id,created_at DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS bh_counts (
  library_id TEXT NOT NULL REFERENCES bh_library(id),
  day TEXT NOT NULL DEFAULT (date('now')),
  guide_id TEXT NOT NULL DEFAULT '',
  event TEXT NOT NULL,
  total INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY(library_id,day,guide_id,event)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS bh_backup (
  library_id TEXT NOT NULL REFERENCES bh_library(id),
  day TEXT NOT NULL,
  PRIMARY KEY(library_id,day)
);
