CREATE TABLE IF NOT EXISTS users (
	id TEXT PRIMARY KEY,
	username TEXT NOT NULL UNIQUE,
	password_hash TEXT NOT NULL,
	password_salt TEXT NOT NULL,
	password_iterations INTEGER NOT NULL,
	created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
	token_hash TEXT PRIMARY KEY,
	user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
	csrf_token TEXT NOT NULL,
	created_at TEXT NOT NULL,
	expires_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS recipes (
	id TEXT PRIMARY KEY,
	user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
	name TEXT NOT NULL,
	clay_body TEXT NOT NULL DEFAULT '',
	materials_text TEXT NOT NULL DEFAULT '',
	notes TEXT NOT NULL DEFAULT '',
	created_at TEXT NOT NULL,
	updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_recipes_user_updated ON recipes(user_id, updated_at);

CREATE TABLE IF NOT EXISTS firings (
	id TEXT PRIMARY KEY,
	user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
	kiln_name TEXT NOT NULL,
	firing_date TEXT NOT NULL,
	cone TEXT NOT NULL,
	atmosphere TEXT NOT NULL DEFAULT '',
	schedule_notes TEXT NOT NULL DEFAULT '',
	created_at TEXT NOT NULL,
	updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_firings_user_date ON firings(user_id, firing_date);

CREATE TABLE IF NOT EXISTS results (
	id TEXT PRIMARY KEY,
	user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
	recipe_id TEXT NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
	firing_id TEXT NOT NULL REFERENCES firings(id) ON DELETE CASCADE,
	title TEXT NOT NULL,
	application_thickness TEXT NOT NULL DEFAULT '',
	result_rating INTEGER NOT NULL CHECK (result_rating BETWEEN 1 AND 5),
	defect_tags TEXT NOT NULL DEFAULT '',
	notes TEXT NOT NULL DEFAULT '',
	is_public INTEGER NOT NULL DEFAULT 0 CHECK (is_public IN (0, 1)),
	public_slug TEXT UNIQUE,
	created_at TEXT NOT NULL,
	updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_results_user_updated ON results(user_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_results_public_slug ON results(public_slug);

CREATE TABLE IF NOT EXISTS credit_events (
	id TEXT PRIMARY KEY,
	user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
	delta INTEGER NOT NULL,
	reason TEXT NOT NULL,
	created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_credit_events_user ON credit_events(user_id, created_at);

CREATE TABLE IF NOT EXISTS audit_events (
	id TEXT PRIMARY KEY,
	user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
	event_type TEXT NOT NULL,
	metadata TEXT NOT NULL DEFAULT '{}',
	created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_audit_events_user ON audit_events(user_id, created_at);
