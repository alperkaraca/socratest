-- SocraTest / SADE Sprint 22.4B — User Contribution Intelligence
-- Additive migration: preserves all existing 0001–0011 tables and rows untouched.
-- Strictly opt-in, privacy-first, revocable, and isolated from Sprint 22.4A corrective learning.

CREATE TABLE IF NOT EXISTS sade_user_contributions (
  contribution_id TEXT PRIMARY KEY,
  source_duel_id TEXT,
  source_event_id TEXT,
  contribution_type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'proposed',
  consent_scope TEXT NOT NULL,
  consent_version TEXT NOT NULL,
  schema_version TEXT NOT NULL,
  engine_version TEXT NOT NULL,
  owner_token_hash TEXT NOT NULL,
  contribution_json TEXT NOT NULL,
  revoked_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sade_uc_duel
  ON sade_user_contributions (source_duel_id);

CREATE INDEX IF NOT EXISTS idx_sade_uc_event
  ON sade_user_contributions (source_event_id);

CREATE INDEX IF NOT EXISTS idx_sade_uc_status
  ON sade_user_contributions (status);

CREATE INDEX IF NOT EXISTS idx_sade_uc_owner
  ON sade_user_contributions (owner_token_hash);

-- Tombstone table so deleted/revoked user contributions can never be resurrected by late retries
CREATE TABLE IF NOT EXISTS sade_user_contribution_revocations (
  target_key TEXT PRIMARY KEY,
  owner_token_hash TEXT,
  revoked_at TEXT NOT NULL
);

-- Versioned, reversible promotion bundles for validated user contribution packs
CREATE TABLE IF NOT EXISTS sade_user_contribution_promotions (
  promotion_id TEXT PRIMARY KEY,
  version TEXT NOT NULL UNIQUE,
  previous_version TEXT,
  status TEXT NOT NULL DEFAULT 'staged',
  bundle_json TEXT NOT NULL,
  evaluation_report_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  rolled_back_at TEXT
);
