-- Sprint 22.4A: Controlled Corrective Learning — Verifiable Candidates & Reversible Promotion Registry
-- Strictly additive tables; leaves arena_duel_learning_events, reflective_reviews,
-- corrective_dialogues, and sade_brain_signals completely untouched.
-- Candidates NEVER auto-promote into live behavior or model fine-tuning.

CREATE TABLE IF NOT EXISTS sade_corrective_learning_candidates (
  candidate_id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL UNIQUE,
  duel_id TEXT NOT NULL,
  turn_id TEXT NOT NULL,
  review_id TEXT NOT NULL,
  corrective_id TEXT,
  philosopher_id TEXT NOT NULL,
  philosopher_persona_version TEXT NOT NULL,
  error_class TEXT NOT NULL CHECK (
    error_class IN (
      'false_attribution',
      'normative_descriptive_conflation',
      'hypothetical_as_endorsed',
      'off_topic_reply',
      'repetitive_questioning',
      'overgeneralization_scope_shift',
      'unclassified_review_needed'
    )
  ),
  status TEXT NOT NULL CHECK (
    status IN (
      'proposed',
      'needs_review',
      'validated',
      'rejected',
      'revoked'
    )
  ),
  correction_scope TEXT NOT NULL,
  source_engine_version TEXT NOT NULL,
  schema_version TEXT NOT NULL,
  owner_token_hash TEXT NOT NULL,
  candidate_json TEXT NOT NULL,
  revoked_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_corrective_candidates_duel_owner
  ON sade_corrective_learning_candidates (duel_id, owner_token_hash);

CREATE INDEX IF NOT EXISTS idx_corrective_candidates_status_class
  ON sade_corrective_learning_candidates (status, error_class, created_at);

CREATE TABLE IF NOT EXISTS sade_learning_promotions (
  promotion_id TEXT PRIMARY KEY,
  version TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL CHECK (status IN ('staged', 'active', 'rolled_back')),
  previous_version TEXT,
  evaluation_hash TEXT NOT NULL,
  metrics_json TEXT NOT NULL,
  bundle_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  rolled_back_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_learning_promotions_status
  ON sade_learning_promotions (status, created_at);
