-- Study progress, per user: XP, the daily study streak, and each flashcard's review schedule.
-- Days are the student's local calendar date (YYYY-MM-DD) as sent by the browser.
CREATE TABLE IF NOT EXISTS study_stats (
  owner_id TEXT PRIMARY KEY,
  xp INTEGER NOT NULL DEFAULT 0,
  streak INTEGER NOT NULL DEFAULT 0,
  best_streak INTEGER NOT NULL DEFAULT 0,
  last_day TEXT,
  day_xp INTEGER NOT NULL DEFAULT 0,      -- XP earned on last_day (daily cap)
  sessions INTEGER NOT NULL DEFAULT 0,    -- finished quizzes + flashcard sessions
  updated_at TEXT NOT NULL,
  FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
);

-- Leitner box per flashcard: 1 = due tomorrow, 2 = in 3 days, 3 = in 7 days, 4 = in 14 days.
-- card_key is a short hash of the card's text, so a regenerated deck starts fresh.
CREATE TABLE IF NOT EXISTS card_reviews (
  owner_id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  card_key TEXT NOT NULL,
  box INTEGER NOT NULL,
  due_day TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (owner_id, session_id, card_key),
  FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_card_reviews_session ON card_reviews(session_id);
