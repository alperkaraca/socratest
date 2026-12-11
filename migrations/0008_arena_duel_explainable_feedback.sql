-- Sprint 22.1: Explainable Feedback Foundation & Ownership Authorization
-- Strictly additive; existing Sprint 21 rows remain valid with NULL feedback_reason.
ALTER TABLE arena_duel_learning_events ADD COLUMN feedback_id TEXT;
ALTER TABLE arena_duel_learning_events ADD COLUMN feedback_reason TEXT;
ALTER TABLE arena_duel_learning_events ADD COLUMN feedback_updated_at TEXT;
ALTER TABLE arena_duel_learning_events ADD COLUMN philosopher_persona_version TEXT;
ALTER TABLE arena_duel_learning_events ADD COLUMN owner_token_hash TEXT;

CREATE INDEX IF NOT EXISTS idx_arena_duel_learning_feedback_id
  ON arena_duel_learning_events (feedback_id);

CREATE INDEX IF NOT EXISTS idx_arena_duel_learning_owner_duel
  ON arena_duel_learning_events (duel_id, owner_token_hash);
