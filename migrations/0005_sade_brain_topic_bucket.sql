-- Socratest Sprint 17 — Contextual Topic Bucket for SADE Brain Signals
-- Adds a text-free topic_bucket enum column (default 'general') so all existing
-- D1 rows remain intact while future signals record contextual philosophical domains.

ALTER TABLE sade_brain_signals
  ADD COLUMN topic_bucket TEXT NOT NULL DEFAULT 'general'
  CHECK (topic_bucket IN (
    'ethics',
    'freedom',
    'justice',
    'ai_will',
    'epistemology',
    'meaning',
    'general'
  ));

CREATE INDEX IF NOT EXISTS idx_sade_brain_topic_move
  ON sade_brain_signals (topic_bucket, move_type);
