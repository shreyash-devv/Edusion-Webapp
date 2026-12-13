-- Brief setup: the learner profile chosen for each note (JSON: goal, level, guide, style, depth, examDate?, focus?).
-- The account's defaults live in users.preferences.learner (no column needed).
ALTER TABLE sessions ADD COLUMN learner_profile TEXT;
