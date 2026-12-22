CREATE TABLE IF NOT EXISTS snapshots (
    id TEXT PRIMARY KEY,
    module_id TEXT NOT NULL,
    schema_version INTEGER NOT NULL,
    mode TEXT NOT NULL,
    lang TEXT NOT NULL,
    payload_hash TEXT NOT NULL UNIQUE,
    payload_json TEXT NOT NULL,
    step_index INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    view_count INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_snapshots_module_created
    ON snapshots (module_id, created_at DESC);
