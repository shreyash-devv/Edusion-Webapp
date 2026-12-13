-- Step-wise brief generation. A long source is read in chunks across several short
-- requests ("continue" calls); progress lives here so a reload or a failed step resumes.
CREATE TABLE IF NOT EXISTS brief_jobs (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'running' CHECK (status IN ('running','completed','failed')),
  mode TEXT NOT NULL CHECK (mode IN ('direct','chunked')),
  language TEXT NOT NULL,
  source_signature TEXT NOT NULL,
  -- JSON: [{"source":0,"start":0,"end":52000}, ...] offsets into the session's readable sources
  chunks TEXT NOT NULL DEFAULT '[]',
  -- JSON array, one entry per chunk: null until read, then an array of evidence notes
  notes TEXT NOT NULL DEFAULT '[]',
  note_tokens INTEGER NOT NULL DEFAULT 0,
  total_chunks INTEGER NOT NULL DEFAULT 0,
  done_chunks INTEGER NOT NULL DEFAULT 0,
  -- final compressed evidence (chunked mode); reused for flashcards/quiz/report/mind map
  evidence TEXT,
  -- 1 when a brief already existed: the new one is asked to differ from it
  regenerate INTEGER NOT NULL DEFAULT 0,
  error_key TEXT,
  failures INTEGER NOT NULL DEFAULT 0,
  -- a step holds the job until this time (ms) so two tabs never read the same chunk twice
  lease_until INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_brief_jobs_session ON brief_jobs(session_id, created_at);
