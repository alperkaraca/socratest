CREATE TABLE IF NOT EXISTS sade_brain_signals (
  signal_id TEXT PRIMARY KEY NOT NULL,
  move_type TEXT NOT NULL CHECK (move_type IN (
    'consequence_tradeoff',
    'evidence_test',
    'principle_conflict',
    'mixed_priority',
    'assumption_probe',
    'clarify_basis'
  )),
  tone_register TEXT NOT NULL CHECK (tone_register IN ('everyday', 'balanced', 'philosophical')),
  source_mode TEXT NOT NULL CHECK (source_mode IN ('gemini', 'local')),
  guided_preference TEXT CHECK (guided_preference IS NULL OR guided_preference IN ('example', 'simple', 'deep')),
  feedback TEXT CHECK (feedback IS NULL OR feedback IN ('helpful', 'not_helpful')),
  received_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_sade_brain_signals_move ON sade_brain_signals (move_type, tone_register);
