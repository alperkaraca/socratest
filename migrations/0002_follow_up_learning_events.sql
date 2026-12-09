CREATE TABLE IF NOT EXISTS follow_up_learning_events (
  event_id TEXT PRIMARY KEY NOT NULL,
  consent_version INTEGER NOT NULL CHECK (consent_version = 1),
  event_json TEXT NOT NULL CHECK (json_valid(event_json)),
  received_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
