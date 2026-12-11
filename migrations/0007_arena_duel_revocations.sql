-- Sprint 21.3: Revocation tombstones so late-arriving uploads cannot resurrect deleted Arena Duel records
CREATE TABLE IF NOT EXISTS arena_duel_revocations (
  target_key TEXT PRIMARY KEY,
  target_type TEXT NOT NULL CHECK (target_type IN ('duel', 'event')),
  revoked_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_arena_duel_revocations_type
  ON arena_duel_revocations (target_type, revoked_at);
