-- Socratest Sprint 06 (v6.0.0) — Cloudflare D1 Philosophical Memory Schema
-- Migration: 0001_socratest_philosophical_memory.sql
-- All timestamps are ISO-8601 UTC strings.
-- Foreign keys and explicit account_id ownership enforced on every private table.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS accounts (
  account_id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  provider_subject TEXT NOT NULL,
  email_hash TEXT,
  display_name TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'deleted')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(provider, provider_subject)
);

CREATE TABLE IF NOT EXISTS auth_sessions (
  session_id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  csrf_token TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  last_seen_at TEXT,
  FOREIGN KEY (account_id) REFERENCES accounts(account_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_auth_sessions_account ON auth_sessions(account_id);
CREATE INDEX IF NOT EXISTS idx_auth_sessions_token_hash ON auth_sessions(token_hash);

CREATE TABLE IF NOT EXISTS memory_preferences (
  account_id TEXT PRIMARY KEY,
  mode TEXT NOT NULL DEFAULT 'off' CHECK (mode IN ('off', 'local_only', 'account_cloud')),
  save_dialogue_summaries INTEGER NOT NULL DEFAULT 0,
  save_philosophical_positions INTEGER NOT NULL DEFAULT 0,
  save_full_transcripts INTEGER NOT NULL DEFAULT 0,
  use_prior_memory_in_dialogues INTEGER NOT NULL DEFAULT 0,
  send_prior_context_to_llm INTEGER NOT NULL DEFAULT 0,
  sync_across_devices INTEGER NOT NULL DEFAULT 0,
  latest_consent_event_id TEXT,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (account_id) REFERENCES accounts(account_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS consent_events (
  consent_event_id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  action TEXT NOT NULL,
  mode TEXT NOT NULL,
  snapshot_json TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  FOREIGN KEY (account_id) REFERENCES accounts(account_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_consent_events_account ON consent_events(account_id, recorded_at);

CREATE TABLE IF NOT EXISTS dialogues (
  dialogue_id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  date TEXT NOT NULL,
  topic TEXT NOT NULL,
  summary_tr TEXT NOT NULL DEFAULT '',
  relevant_statements_json TEXT NOT NULL DEFAULT '[]',
  unresolved_questions_json TEXT NOT NULL DEFAULT '[]',
  concepts_json TEXT NOT NULL DEFAULT '[]',
  parent_dialogue_id TEXT,
  originating_question_id TEXT,
  originating_question_text TEXT,
  full_transcript_included INTEGER NOT NULL DEFAULT 0,
  consent_event_id TEXT,
  reasoning_revision INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'deleted')),
  source_origin TEXT NOT NULL DEFAULT 'socratest_v6',
  idempotency_key TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (account_id) REFERENCES accounts(account_id) ON DELETE CASCADE,
  UNIQUE(account_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_dialogues_account_date ON dialogues(account_id, date);
CREATE INDEX IF NOT EXISTS idx_dialogues_parent ON dialogues(account_id, parent_dialogue_id);

CREATE TABLE IF NOT EXISTS dialogue_turns (
  turn_id TEXT PRIMARY KEY,
  dialogue_id TEXT NOT NULL,
  account_id TEXT NOT NULL,
  turn_index INTEGER NOT NULL,
  stage_label TEXT,
  question_text TEXT,
  user_text TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (dialogue_id) REFERENCES dialogues(dialogue_id) ON DELETE CASCADE,
  FOREIGN KEY (account_id) REFERENCES accounts(account_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_dialogue_turns_dlg ON dialogue_turns(account_id, dialogue_id, turn_index);

CREATE TABLE IF NOT EXISTS portrait_records (
  portrait_id TEXT PRIMARY KEY,
  dialogue_id TEXT NOT NULL,
  account_id TEXT NOT NULL,
  portrait_version TEXT NOT NULL DEFAULT '5.5.0',
  reasoning_revision INTEGER NOT NULL DEFAULT 1,
  evidence_quality TEXT NOT NULL DEFAULT 'limited',
  user_verification_status TEXT NOT NULL DEFAULT 'pending_user_review',
  portrait_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (dialogue_id) REFERENCES dialogues(dialogue_id) ON DELETE CASCADE,
  FOREIGN KEY (account_id) REFERENCES accounts(account_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_portrait_records_account ON portrait_records(account_id, dialogue_id);

CREATE TABLE IF NOT EXISTS memory_records (
  memory_id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  originating_dialogue_id TEXT NOT NULL,
  original_user_wording TEXT NOT NULL,
  normalized_interpretation TEXT NOT NULL,
  concept TEXT NOT NULL,
  concepts_json TEXT NOT NULL DEFAULT '[]',
  position_text TEXT NOT NULL,
  context_scope TEXT NOT NULL DEFAULT 'genel',
  epistemic_category TEXT NOT NULL,
  attribution TEXT NOT NULL DEFAULT 'self',
  confirmation_status TEXT NOT NULL DEFAULT 'tentative',
  revision_status TEXT NOT NULL DEFAULT 'current',
  status TEXT NOT NULL DEFAULT 'tentative' CHECK (status IN ('tentative', 'confirmed', 'superseded', 'retracted', 'rejected', 'unresolved', 'deleted')),
  reasoning_revision INTEGER NOT NULL DEFAULT 1,
  memory_revision INTEGER NOT NULL DEFAULT 1,
  consent_event_id TEXT,
  supersedes_memory_id TEXT,
  superseded_by_memory_id TEXT,
  valid_from TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  last_reaffirmed_at TEXT,
  idempotency_key TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (account_id) REFERENCES accounts(account_id) ON DELETE CASCADE,
  UNIQUE(account_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_memory_records_account_status ON memory_records(account_id, status);
CREATE INDEX IF NOT EXISTS idx_memory_records_concept ON memory_records(account_id, concept);

CREATE TABLE IF NOT EXISTS memory_evidence (
  evidence_id TEXT PRIMARY KEY,
  memory_id TEXT NOT NULL,
  account_id TEXT NOT NULL,
  statement_id TEXT NOT NULL,
  proposition_id TEXT,
  quote_text TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (memory_id) REFERENCES memory_records(memory_id) ON DELETE CASCADE,
  FOREIGN KEY (account_id) REFERENCES accounts(account_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_memory_evidence_mem ON memory_evidence(account_id, memory_id);

CREATE TABLE IF NOT EXISTS memory_revisions (
  revision_id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  prior_memory_id TEXT NOT NULL,
  next_memory_id TEXT NOT NULL,
  transition_kind TEXT NOT NULL,
  supersedes_prior INTEGER NOT NULL DEFAULT 0,
  explanation_tr TEXT NOT NULL DEFAULT '',
  recorded_at TEXT NOT NULL,
  FOREIGN KEY (account_id) REFERENCES accounts(account_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_memory_revisions_account ON memory_revisions(account_id, recorded_at);

CREATE TABLE IF NOT EXISTS memory_relationships (
  relationship_id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  from_node_id TEXT NOT NULL,
  to_node_id TEXT NOT NULL,
  relation_type TEXT NOT NULL,
  observation_kind TEXT NOT NULL DEFAULT 'observed' CHECK (observation_kind IN ('observed', 'inferred')),
  epistemic_status TEXT NOT NULL DEFAULT 'verified_record',
  context_scope TEXT NOT NULL DEFAULT 'genel',
  supporting_evidence_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  FOREIGN KEY (account_id) REFERENCES accounts(account_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_memory_relationships_account ON memory_relationships(account_id);

CREATE TABLE IF NOT EXISTS deletion_jobs (
  job_id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  scope TEXT NOT NULL,
  target_id TEXT,
  status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('pending', 'completed', 'failed')),
  requested_at TEXT NOT NULL,
  completed_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_deletion_jobs_account ON deletion_jobs(account_id, requested_at);
