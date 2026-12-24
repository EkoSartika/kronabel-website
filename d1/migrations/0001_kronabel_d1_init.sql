-- =============================================================================
-- KRONABEL WEBSITE CMS & AUTH - CLOUDFLARE D1 INITIAL MIGRATION
-- File: d1/migrations/0001_kronabel_d1_init.sql
-- Target Runtime: Cloudflare D1 (SQLite)
-- =============================================================================

-- 1. TABEL ADMIN USERS
CREATE TABLE IF NOT EXISTS admin_users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    password_salt TEXT NOT NULL,
    password_algo TEXT NOT NULL DEFAULT 'pbkdf2-sha256:pending-benchmark',
    role TEXT NOT NULL DEFAULT 'admin' CHECK (role IN ('superadmin', 'admin', 'editor')),
    is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    must_reset_password INTEGER NOT NULL DEFAULT 0 CHECK (must_reset_password IN (0, 1)),
    token_version INTEGER NOT NULL DEFAULT 1,
    last_login_at TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_admin_users_role_active
    ON admin_users(role, is_active);

-- 2. TABEL ADMIN SESSIONS
CREATE TABLE IF NOT EXISTS admin_sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    token_version_snapshot INTEGER NOT NULL,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    last_seen_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    ip_hash TEXT,
    user_agent TEXT
);

CREATE INDEX IF NOT EXISTS idx_admin_sessions_user_id
    ON admin_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_admin_sessions_expires_at
    ON admin_sessions(expires_at);

-- 3. TABEL SITE SETTINGS
CREATE TABLE IF NOT EXISTS site_settings (
    key TEXT PRIMARY KEY CHECK (key IN ('general', 'donation', 'release')),
    value TEXT NOT NULL CHECK (json_valid(value)),
    description TEXT,
    is_public INTEGER NOT NULL DEFAULT 0 CHECK (is_public IN (0, 1)),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_by TEXT REFERENCES admin_users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_site_settings_public
    ON site_settings(is_public);

-- 4. TABEL SITE CONTENT
CREATE TABLE IF NOT EXISTS site_content (
    key TEXT PRIMARY KEY,
    page TEXT NOT NULL,
    section TEXT NOT NULL,
    title TEXT,
    content TEXT NOT NULL CHECK (json_valid(content)),
    status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('draft', 'published')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_by TEXT REFERENCES admin_users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_site_content_page
    ON site_content(page);
CREATE INDEX IF NOT EXISTS idx_site_content_status
    ON site_content(status);

-- 5. TABEL FEEDBACK (SARAN & MASUKAN)
CREATE TABLE IF NOT EXISTS feedback (
    id TEXT PRIMARY KEY,
    name TEXT CHECK (name IS NULL OR length(name) <= 100),
    email TEXT CHECK (email IS NULL OR length(email) <= 100),
    category TEXT NOT NULL CHECK (category IN ('saran', 'kritik', 'bug', 'fitur', 'lainnya')),
    message TEXT NOT NULL CHECK (length(message) >= 5 AND length(message) <= 3000),
    status TEXT NOT NULL DEFAULT 'baru' CHECK (status IN ('baru', 'dibaca', 'diproses', 'selesai')),
    ip_hash TEXT CHECK (ip_hash IS NULL OR length(ip_hash) <= 64),
    user_agent TEXT CHECK (user_agent IS NULL OR length(user_agent) <= 200),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_feedback_category
    ON feedback(category);
CREATE INDEX IF NOT EXISTS idx_feedback_status
    ON feedback(status);
CREATE INDEX IF NOT EXISTS idx_feedback_ip_hash
    ON feedback(ip_hash);
CREATE INDEX IF NOT EXISTS idx_feedback_created_at
    ON feedback(created_at DESC);

-- 6. TABEL CONTENT HISTORY (AUDIT TRAIL)
CREATE TABLE IF NOT EXISTS content_history (
    id TEXT PRIMARY KEY,
    content_key TEXT NOT NULL,
    page TEXT NOT NULL,
    section TEXT NOT NULL,
    content TEXT NOT NULL CHECK (json_valid(content)),
    status TEXT NOT NULL CHECK (status IN ('draft', 'published')),
    changed_by TEXT REFERENCES admin_users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_content_history_key
    ON content_history(content_key);
CREATE INDEX IF NOT EXISTS idx_content_history_created_at
    ON content_history(created_at DESC);
