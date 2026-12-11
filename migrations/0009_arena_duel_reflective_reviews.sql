-- Sprint 22.2: Reflective Reasoning Engine — Evidence-Grounded Feedback Reviews
-- Strictly additive table; leaves arena_duel_learning_events and sade_brain_signals untouched.
-- Never promotes reflective reviews into verified training labels.

CREATE TABLE IF NOT EXISTS arena_duel_reflective_reviews (
  review_id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL UNIQUE,
  duel_id TEXT NOT NULL,
  feedback_id TEXT,
  philosopher_id TEXT NOT NULL,
  philosopher_persona_version TEXT NOT NULL,
  verdict TEXT NOT NULL CHECK (
    verdict IN (
      'supported',
      'partially_supported',
      'not_supported',
      'insufficient_context',
      'analysis_unavailable'
    )
  ),
  uncertainty TEXT NOT NULL CHECK (uncertainty IN ('low', 'medium', 'high')),
  engine_version TEXT NOT NULL,
  schema_version TEXT NOT NULL,
  owner_token_hash TEXT NOT NULL,
  review_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_reflective_reviews_duel_owner
  ON arena_duel_reflective_reviews (duel_id, owner_token_hash);

CREATE INDEX IF NOT EXISTS idx_reflective_reviews_verdict_created
  ON arena_duel_reflective_reviews (verdict, created_at);
