-- ============================================================================
-- Altar Boys App: relational schema (SQLite on the phone, PostgreSQL online)
-- Version 1.  Written to be valid in both; the only SQLite-specific line is the PRAGMA.
--
-- Rules
--   * Every table has: id (UUID text), created_at, updated_at (epoch ms), deleted_at (NULL = live; set = soft-deleted,
--     never erased, so a later sync can tell "deleted" from "never existed"), device_id (which phone wrote it).
--   * Relationships and allowed values are enforced HERE, not only in screens: a bad row cannot be stored.
--   * One attendance row per child per session (session_key), so a register can never double-count.
-- ============================================================================
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA foreign_keys = ON;

CREATE TABLE schema_info (
  version      INTEGER NOT NULL
);
INSERT INTO schema_info (version) VALUES (1);

CREATE TABLE parish (
  id           TEXT PRIMARY KEY,
  name         TEXT NOT NULL,
  group_name   TEXT NOT NULL DEFAULT 'Altar Boys',
  place        TEXT NOT NULL DEFAULT '',
  contact      TEXT NOT NULL DEFAULT '',
  created_at   INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER, device_id TEXT
);

-- Weekly Mass timetables: "Regular", plus special ones (Lent, Christmas ...). Exactly one is in use.
CREATE TABLE schedules (
  id           TEXT PRIMARY KEY,
  parish_id    TEXT NOT NULL REFERENCES parish(id),
  name         TEXT NOT NULL,
  is_active    INTEGER NOT NULL DEFAULT 0 CHECK (is_active IN (0, 1)),
  created_at   INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER, device_id TEXT
);

CREATE TABLE mass_slots (
  id           TEXT PRIMARY KEY,
  schedule_id  TEXT NOT NULL REFERENCES schedules(id) ON DELETE CASCADE,
  weekday      INTEGER NOT NULL CHECK (weekday BETWEEN 0 AND 6),          -- 0 = Sunday
  start_time   TEXT NOT NULL CHECK (start_time GLOB '[0-2][0-9]:[0-5][0-9]'),  -- 24-hour "HH:MM"
  created_at   INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER, device_id TEXT,
  UNIQUE (schedule_id, weekday, start_time)
);

CREATE TABLE children (
  id               TEXT PRIMARY KEY,
  name             TEXT NOT NULL CHECK (length(trim(name)) > 0),
  dob              TEXT CHECK (dob IS NULL OR dob GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  class            TEXT NOT NULL DEFAULT '',
  school           TEXT NOT NULL DEFAULT '',
  unit             TEXT NOT NULL DEFAULT '',
  near_units       TEXT NOT NULL DEFAULT '[]',                              -- JSON array, up to 3
  joined_under     TEXT NOT NULL DEFAULT '',                                -- parish priest in office when the child joined
  joined_on        TEXT,
  level            TEXT NOT NULL DEFAULT 'experienced' CHECK (level IN ('beginner', 'experienced', 'senior')),
  height_cm        REAL CHECK (height_cm IS NULL OR (height_cm >= 50 AND height_cm <= 220)),
  consent_given    INTEGER NOT NULL DEFAULT 0 CHECK (consent_given IN (0, 1)),
  consent_date     TEXT,
  notes            TEXT NOT NULL DEFAULT '',
  status           TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive', 'retired', 'archived')),
  extra            TEXT NOT NULL DEFAULT '{}',                              -- JSON: legacy fields kept so no information is lost
  created_at       INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER, device_id TEXT
);

-- Parents / guardians are separate so they can get their own login later.
CREATE TABLE guardians (
  id           TEXT PRIMARY KEY,
  child_id     TEXT NOT NULL REFERENCES children(id) ON DELETE CASCADE,
  relation     TEXT NOT NULL CHECK (relation IN ('father', 'mother', 'guardian')),
  name         TEXT NOT NULL DEFAULT '',
  phone        TEXT NOT NULL DEFAULT '',
  is_primary   INTEGER NOT NULL DEFAULT 0 CHECK (is_primary IN (0, 1)),   -- the WhatsApp number
  created_at   INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER, device_id TEXT
);

CREATE TABLE assignments (
  id           TEXT PRIMARY KEY,
  child_id     TEXT NOT NULL REFERENCES children(id) ON DELETE CASCADE,
  slot_id      TEXT NOT NULL REFERENCES mass_slots(id) ON DELETE CASCADE,
  is_head_boy  INTEGER NOT NULL DEFAULT 0 CHECK (is_head_boy IN (0, 1)),
  created_at   INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER, device_id TEXT,
  UNIQUE (child_id, slot_id)
);

CREATE TABLE events (
  id           TEXT PRIMARY KEY,
  event_date   TEXT NOT NULL CHECK (event_date GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  title        TEXT NOT NULL CHECK (length(trim(title)) > 0),
  type         TEXT NOT NULL DEFAULT 'other' CHECK (type IN ('feast', 'meeting', 'training', 'retreat', 'holiday', 'other')),
  time_text    TEXT NOT NULL DEFAULT '',
  notes        TEXT NOT NULL DEFAULT '',
  created_at   INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER, device_id TEXT
);

-- kind 'mass'    : slot_id set, session_key = 'mass:<slot_id>:<date>'
-- kind 'meeting' : event_id set (or NULL for a free-dated meeting), session_key = 'meeting:<event_or_date>'
CREATE TABLE attendance (
  id           TEXT PRIMARY KEY,
  child_id     TEXT NOT NULL REFERENCES children(id) ON DELETE CASCADE,
  kind         TEXT NOT NULL CHECK (kind IN ('mass', 'meeting')),
  slot_id      TEXT REFERENCES mass_slots(id),
  event_id     TEXT REFERENCES events(id),
  session_date TEXT NOT NULL CHECK (session_date GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  session_key  TEXT NOT NULL,
  status       TEXT NOT NULL CHECK (status IN ('present', 'absent', 'leave', 'late')),
  duty         TEXT NOT NULL DEFAULT '' CHECK (duty IN ('', 'P', 'L', 'D')),
  created_at   INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER, device_id TEXT,
  UNIQUE (child_id, session_key),
  CHECK ((kind = 'mass' AND slot_id IS NOT NULL) OR kind = 'meeting')
);

CREATE TABLE import_batches (
  id           TEXT PRIMARY KEY,
  kind         TEXT NOT NULL,
  file_name    TEXT NOT NULL DEFAULT '',
  summary      TEXT NOT NULL DEFAULT '{}',                                  -- JSON: ids added / records changed, for Undo
  created_at   INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER, device_id TEXT
);

CREATE TABLE audit_log (
  id           TEXT PRIMARY KEY,
  action       TEXT NOT NULL,
  detail       TEXT NOT NULL DEFAULT '',
  created_at   INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER, device_id TEXT
);

CREATE TABLE settings (
  key          TEXT PRIMARY KEY,
  value        TEXT NOT NULL,                                               -- JSON
  updated_at   INTEGER NOT NULL
);

CREATE INDEX idx_attendance_child   ON attendance (child_id);
CREATE INDEX idx_attendance_date    ON attendance (session_date);
CREATE INDEX idx_assignments_slot   ON assignments (slot_id);
CREATE INDEX idx_guardians_child    ON guardians (child_id);
CREATE INDEX idx_events_date        ON events (event_date);
CREATE INDEX idx_children_status    ON children (status);
CREATE INDEX idx_children_consent   ON children (consent_given);

-- Mass attendance per child over live rows (reports and the Home screen read this).
CREATE VIEW v_mass_attendance AS
SELECT child_id,
       COUNT(*)                                          AS sessions,
       SUM(CASE WHEN status = 'present' THEN 1 ELSE 0 END) AS present,
       ROUND(100.0 * SUM(CASE WHEN status = 'present' THEN 1 ELSE 0 END) / COUNT(*)) AS percent
FROM attendance
WHERE kind = 'mass' AND deleted_at IS NULL
GROUP BY child_id;
