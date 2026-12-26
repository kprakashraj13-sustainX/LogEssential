-- LogSentinel PostgreSQL Schema (compatible with PostgreSQL 15+ & Neon)

CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    username VARCHAR(64) UNIQUE NOT NULL,
    email VARCHAR(160) UNIQUE NOT NULL,
    full_name VARCHAR(160) NOT NULL,
    password_hash TEXT NOT NULL,
    role VARCHAR(32) NOT NULL DEFAULT 'analyst', -- admin | analyst | viewer
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS log_sources (
    id SERIAL PRIMARY KEY,
    name VARCHAR(128) UNIQUE NOT NULL,
    source_type VARCHAR(64) NOT NULL, -- server | firewall | cloud | database | application
    host VARCHAR(128) NOT NULL,
    log_format VARCHAR(32) NOT NULL, -- json | csv | xml | syslog | custom
    status VARCHAR(32) NOT NULL DEFAULT 'active', -- active | offline | degraded
    last_seen TIMESTAMPTZ,
    total_ingested INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS raw_evidence (
    id SERIAL PRIMARY KEY,
    source_name VARCHAR(128) NOT NULL,
    filename VARCHAR(255) NOT NULL,
    ingest_method VARCHAR(32) NOT NULL, -- upload | syslog | api
    log_format VARCHAR(32) NOT NULL,
    sha256_hash CHAR(64) NOT NULL,
    byte_size INTEGER NOT NULL,
    record_count INTEGER NOT NULL DEFAULT 0,
    raw_content TEXT NOT NULL,
    storage_path TEXT NOT NULL,
    integrity_status VARCHAR(32) NOT NULL DEFAULT 'verified',
    uploaded_by VARCHAR(64),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS normalized_logs (
    id SERIAL PRIMARY KEY,
    evidence_id INTEGER REFERENCES raw_evidence(id) ON DELETE SET NULL,
    source_id INTEGER REFERENCES log_sources(id) ON DELETE SET NULL,
    event_time TIMESTAMPTZ NOT NULL,
    class_uid INTEGER NOT NULL,
    class_name VARCHAR(64) NOT NULL,
    category_name VARCHAR(64) NOT NULL,
    activity_name VARCHAR(64) NOT NULL,
    severity_id INTEGER NOT NULL,
    severity VARCHAR(24) NOT NULL, -- normal | warning | high | critical
    source_system VARCHAR(128) NOT NULL,
    source_type VARCHAR(64) NOT NULL,
    actor_user VARCHAR(128),
    src_ip VARCHAR(64),
    dst_ip VARCHAR(64),
    dst_port INTEGER,
    status VARCHAR(32) NOT NULL,
    message TEXT NOT NULL,
    anomaly_score DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    is_anomalous BOOLEAN NOT NULL DEFAULT FALSE,
    risk_score INTEGER NOT NULL DEFAULT 0,
    ocsf_payload JSONB NOT NULL,
    raw_line TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_normalized_logs_event_time ON normalized_logs(event_time DESC);
CREATE INDEX IF NOT EXISTS idx_normalized_logs_severity ON normalized_logs(severity);
CREATE INDEX IF NOT EXISTS idx_normalized_logs_actor_user ON normalized_logs(actor_user);
CREATE INDEX IF NOT EXISTS idx_normalized_logs_src_ip ON normalized_logs(src_ip);

CREATE TABLE IF NOT EXISTS custom_parsers (
    id SERIAL PRIMARY KEY,
    name VARCHAR(128) UNIQUE NOT NULL,
    log_format VARCHAR(32) NOT NULL DEFAULT 'regex',
    pattern TEXT NOT NULL,
    field_mapping JSONB NOT NULL,
    sample_log TEXT NOT NULL,
    created_by VARCHAR(64),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS incidents (
    id SERIAL PRIMARY KEY,
    title VARCHAR(200) NOT NULL,
    severity VARCHAR(24) NOT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'open', -- open | investigating | resolved | false_positive
    risk_score INTEGER NOT NULL DEFAULT 50,
    affected_account VARCHAR(128),
    source_system VARCHAR(128),
    src_ip VARCHAR(64),
    summary TEXT NOT NULL,
    narrative TEXT NOT NULL,
    recommended_steps JSONB NOT NULL,
    correlated_log_ids JSONB NOT NULL,
    analyst_feedback TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS alerts (
    id SERIAL PRIMARY KEY,
    incident_id INTEGER REFERENCES incidents(id) ON DELETE CASCADE,
    log_id INTEGER REFERENCES normalized_logs(id) ON DELETE CASCADE,
    title VARCHAR(200) NOT NULL,
    description TEXT NOT NULL,
    severity VARCHAR(24) NOT NULL,
    source_system VARCHAR(128) NOT NULL,
    rule_name VARCHAR(128) NOT NULL,
    acknowledged BOOLEAN NOT NULL DEFAULT FALSE,
    false_positive BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS system_settings (
    key VARCHAR(64) PRIMARY KEY,
    value VARCHAR(255) NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS parse_outcomes (
    evidence_id INTEGER PRIMARY KEY REFERENCES raw_evidence(id),
    attempted INTEGER NOT NULL, parsed INTEGER NOT NULL,
    encoding VARCHAR(16) NOT NULL, measured_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_parse_outcomes_measured_at ON parse_outcomes(measured_at);
CREATE TABLE IF NOT EXISTS incident_changes (
    id SERIAL PRIMARY KEY, incident_id INTEGER NOT NULL REFERENCES incidents(id),
    status VARCHAR(32) NOT NULL, changed_by INTEGER NOT NULL REFERENCES users(id),
    at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_incident_changes_incident_id ON incident_changes(incident_id);
CREATE INDEX IF NOT EXISTS ix_normalized_logs_source_system ON normalized_logs(source_system);
