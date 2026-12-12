-- Sprint 22.3: Corrective Dialogue Engine — Evidence-Grounded Turn Annotations & Epilogues
-- Strictly additive table; never alters arena_duel_learning_events or duel scores.
-- Never promotes corrective dialogue annotations into verified training labels.

CREATE TABLE IF NOT EXISTS arena_duel_corrective_dialogues (
  corrective_id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL UNIQUE,
  duel_id TEXT NOT NULL,
  turn_id TEXT NOT NULL,
  review_id TEXT,
  philosopher_id TEXT NOT NULL,
  philosopher_persona_version TEXT NOT NULL,
  feedback_type TEXT NOT NULL CHECK (feedback_type IN ('misrepresented', 'unhelpful')),
  outcome_mode TEXT NOT NULL CHECK (
    outcome_mode IN (
      'scoped_correction',
      'partial_scoped_correction',
      'stand_ground_with_clarification',
      'ask_clarifying_question',
      'unavailable'
    )
  ),
  source_mode TEXT NOT NULL CHECK (
    source_mode IN (
      'local_deterministic',
      'server_deterministic',
      'server_hybrid_validated',
      'server_deterministic_fallback'
    )
  ),
  uncertainty TEXT NOT NULL CHECK (uncertainty IN ('low', 'medium', 'high')),
  engine_version TEXT NOT NULL,
  schema_version TEXT NOT NULL,
  owner_token_hash TEXT NOT NULL,
  corrective_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_corrective_dialogues_duel_owner
  ON arena_duel_corrective_dialogues (duel_id, owner_token_hash);

CREATE INDEX IF NOT EXISTS idx_corrective_dialogues_outcome_created
  ON arena_duel_corrective_dialogues (outcome_mode, created_at);
