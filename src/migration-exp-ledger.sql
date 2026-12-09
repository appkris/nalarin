-- Ledger EXP: satu baris per (sesi, sumber). UNIQUE membuat retry submit tidak pernah menggandakan EXP.
CREATE TABLE IF NOT EXISTS exp_events (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     TEXT    NOT NULL,
  source      TEXT    NOT NULL CHECK (source IN
                ('CORRECT_ANSWERS','LEVEL_PASS_BONUS','PARTICIPATION','REPEAT_PRACTICE')),
  amount      INTEGER NOT NULL CHECK (amount > 0),
  session_id  TEXT    NOT NULL,
  created_at  TEXT    NOT NULL DEFAULT (datetime('now')),
  UNIQUE (session_id, source)
);
CREATE INDEX IF NOT EXISTS idx_exp_events_user ON exp_events (user_id, created_at);

-- Progres per level. passed dipisah dari best_score karena situasi/proyektif tidak punya skor.
CREATE TABLE IF NOT EXISTS user_level_progress (
  user_id    TEXT    NOT NULL,
  category   TEXT    NOT NULL,
  level      INTEGER NOT NULL CHECK (level BETWEEN 0 AND 10),
  best_score REAL    NOT NULL DEFAULT 0,
  stars      INTEGER NOT NULL DEFAULT 0 CHECK (stars BETWEEN 0 AND 3),
  passed     INTEGER NOT NULL DEFAULT 0,
  attempts   INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT    NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, category, level)
);
