-- Accounts, passkeys, sessions, recovery codes and cloud file metadata (D35, D36, D37).
-- File contents live in R2 under users/<user id>/<file id>.

CREATE TABLE users (
	id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	display_name text NOT NULL CHECK (char_length(display_name) BETWEEN 1 AND 64),
	plan text NOT NULL DEFAULT 'free',
	storage_used bigint NOT NULL DEFAULT 0 CHECK (storage_used >= 0),
	created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE passkeys (
	id text PRIMARY KEY,
	user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	public_key bytea NOT NULL,
	counter bigint NOT NULL DEFAULT 0,
	transports text[] NOT NULL DEFAULT '{}',
	created_at timestamptz NOT NULL DEFAULT now(),
	last_used_at timestamptz
);
CREATE INDEX passkeys_user ON passkeys (user_id);

-- Single-use WebAuthn challenges. A registration challenge carries the display name to create.
CREATE TABLE challenges (
	id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	kind text NOT NULL CHECK (kind IN ('register', 'login', 'add-passkey')),
	challenge text NOT NULL,
	user_id uuid REFERENCES users (id) ON DELETE CASCADE,
	pending_user_id uuid,
	display_name text,
	expires_at timestamptz NOT NULL
);
CREATE INDEX challenges_expiry ON challenges (expires_at);

-- Only the SHA-256 of each session token is stored.
CREATE TABLE sessions (
	token_hash text PRIMARY KEY,
	user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	created_at timestamptz NOT NULL DEFAULT now(),
	expires_at timestamptz NOT NULL
);
CREATE INDEX sessions_user ON sessions (user_id);

-- Only the SHA-256 of each code is stored. A code has 80 random bits, so it identifies its user.
CREATE TABLE recovery_codes (
	code_hash text PRIMARY KEY,
	user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	used_at timestamptz
);
CREATE INDEX recovery_codes_user ON recovery_codes (user_id);

CREATE TABLE files (
	id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 255),
	type text NOT NULL,
	size bigint NOT NULL CHECK (size >= 0),
	created_at timestamptz NOT NULL DEFAULT now(),
	modified_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX files_user ON files (user_id, modified_at DESC);
