CREATE TABLE IF NOT EXISTS runs (
  id         TEXT PRIMARY KEY,
  course_id  TEXT NOT NULL,
  mode       TEXT NOT NULL,
  name       TEXT NOT NULL,
  skin       TEXT NOT NULL,
  value      REAL NOT NULL,
  stars      INTEGER NOT NULL,
  falls      INTEGER NOT NULL,
  ghost_id   TEXT,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_runs_board ON runs (course_id, mode, value);

CREATE TABLE IF NOT EXISTS ghosts (
  id         TEXT PRIMARY KEY,
  course_id  TEXT NOT NULL,
  mode       TEXT NOT NULL,
  frames     TEXT NOT NULL,
  splits     TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
