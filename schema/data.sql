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
CREATE TABLE IF NOT EXISTS bh_seed (
  library_id TEXT PRIMARY KEY REFERENCES bh_library(id)
);
CREATE TABLE IF NOT EXISTS bh_category (
  library_id TEXT NOT NULL REFERENCES bh_library(id),
  id TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  position INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(library_id,id)
);
CREATE TABLE IF NOT EXISTS bh_guide (
  library_id TEXT NOT NULL REFERENCES bh_library(id),
  id TEXT NOT NULL,
  draft TEXT NOT NULL CHECK(json_valid(draft)),
  published TEXT CHECK(published IS NULL OR json_valid(published)),
  revision INTEGER NOT NULL DEFAULT 1,
  archived INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(library_id,id)
);
CREATE TABLE IF NOT EXISTS bh_version (
  library_id TEXT NOT NULL,
  guide_id TEXT NOT NULL,
  id INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  content TEXT NOT NULL CHECK(json_valid(content)),
  PRIMARY KEY(library_id,guide_id,id),
  FOREIGN KEY(library_id,guide_id) REFERENCES bh_guide(library_id,id)
);
CREATE TABLE IF NOT EXISTS bh_media (
  library_id TEXT NOT NULL REFERENCES bh_library(id),
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  mime TEXT NOT NULL,
  object_key TEXT NOT NULL,
  size INTEGER NOT NULL,
  PRIMARY KEY(library_id,id)
);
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
CREATE INDEX IF NOT EXISTS bh_feedback_recent ON bh_feedback(library_id,created_at DESC);
CREATE TABLE IF NOT EXISTS bh_counts (
  library_id TEXT NOT NULL REFERENCES bh_library(id),
  day TEXT NOT NULL DEFAULT (date('now')),
  guide_id TEXT NOT NULL DEFAULT '',
  event TEXT NOT NULL,
  total INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY(library_id,day,guide_id,event)
);
CREATE TABLE IF NOT EXISTS bh_backup (
  library_id TEXT NOT NULL REFERENCES bh_library(id),
  day TEXT NOT NULL,
  PRIMARY KEY(library_id,day)
);
