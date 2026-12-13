-- My notes: the student's own writing inside a study note (one per person per note).
-- content_html is sanitised on the server (src/lib/notes-html.ts): only p, h1, h2, strong, em, u, s,
-- ul, ol, li (data-checked), blockquote, code and br. updated_at is the version used to spot edits
-- from another tab. Regenerating the brief or a tool never touches this table.
CREATE TABLE IF NOT EXISTS user_notes (
  owner_id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  content_html TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL,
  PRIMARY KEY (owner_id, session_id),
  FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_user_notes_session ON user_notes(session_id);
