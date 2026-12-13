-- Small facts about the AI provider that should survive across requests, e.g. "the OCR model
-- has no quota on this plan until <time>", so we stop calling it and get no wasted 429s.
CREATE TABLE IF NOT EXISTS provider_flags (
  name TEXT PRIMARY KEY,
  until_ms INTEGER NOT NULL
);
