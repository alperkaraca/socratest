-- Sprint 21: Consent-gated Arena Duel learning events (strictly additive; preserves existing tables)
CREATE TABLE IF NOT EXISTS arena_duel_learning_events (
  event_id TEXT PRIMARY KEY,
  duel_id TEXT NOT NULL,
  turn_id TEXT NOT NULL,
  parent_turn_id TEXT,
  consent_scope TEXT NOT NULL CHECK (consent_scope = 'duel_text_contribution'),
  consent_version INTEGER NOT NULL,
  philosopher_id TEXT NOT NULL,
  user_move_type TEXT NOT NULL,
  sade_move_type TEXT NOT NULL,
  response_source TEXT NOT NULL CHECK (response_source IN ('gemini', 'local')),
  review_status TEXT NOT NULL DEFAULT 'unreviewed' CHECK (review_status IN ('unreviewed', 'reviewed', 'disputed')),
  user_feedback TEXT CHECK (user_feedback IS NULL OR user_feedback IN ('helpful', 'unhelpful', 'misrepresented')),
  event_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_arena_duel_learning_duel_id
  ON arena_duel_learning_events (duel_id);

CREATE INDEX IF NOT EXISTS idx_arena_duel_learning_review_status
  ON arena_duel_learning_events (review_status, consent_scope);
