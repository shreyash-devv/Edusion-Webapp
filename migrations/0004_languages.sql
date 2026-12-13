-- Interface language saved to the account (en, hi, mr, es). NULL = not chosen yet.
ALTER TABLE users ADD COLUMN language TEXT;
-- The language a brief (and the flashcards/quiz/report/mind map built from it) was written in.
-- Briefs made before this change were written in English.
ALTER TABLE briefs ADD COLUMN language TEXT NOT NULL DEFAULT 'en';
