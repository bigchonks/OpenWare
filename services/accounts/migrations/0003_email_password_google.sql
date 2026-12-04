-- Email addresses, passwords and Google sign-in beside passkeys (D60).

-- An address is stored lower-cased and only once it is verified, so two accounts never share one.
ALTER TABLE users
	ADD COLUMN email text CHECK (char_length(email) BETWEEN 3 AND 254),
	ADD COLUMN password_hash text,
	ADD COLUMN password_failures integer NOT NULL DEFAULT 0,
	ADD COLUMN password_failed_at timestamptz;
CREATE UNIQUE INDEX users_email ON users (email);

-- A sign-in with another provider. An account holds at most one identity of each provider.
CREATE TABLE identities (
	provider text NOT NULL CHECK (provider IN ('google')),
	subject text NOT NULL,
	user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	email text NOT NULL,
	created_at timestamptz NOT NULL DEFAULT now(),
	PRIMARY KEY (provider, subject)
);
CREATE UNIQUE INDEX identities_user ON identities (user_id, provider);

-- A code sent by email: for a sign-up, whose name and password hash wait here, for a password
-- reset, or for an account's new address. Only the SHA-256 of the code is stored. A row without a
-- hash stands for a request that got another email and that no code completes.
CREATE TABLE email_codes (
	id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	kind text NOT NULL CHECK (kind IN ('sign-up', 'reset', 'email')),
	email text NOT NULL,
	code_hash text,
	user_id uuid REFERENCES users (id) ON DELETE CASCADE,
	display_name text,
	password_hash text,
	attempts integer NOT NULL DEFAULT 0,
	created_at timestamptz NOT NULL DEFAULT now(),
	expires_at timestamptz NOT NULL
);
CREATE INDEX email_codes_email ON email_codes (email, created_at);
CREATE INDEX email_codes_expiry ON email_codes (expires_at);
