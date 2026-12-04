-- Sign-in for the Openware app (D61). A session belongs to a browser or to the Openware app on one
-- computer, and an app's session carries that computer's name. The id names a session to its
-- owner without its token.

ALTER TABLE sessions
	ADD COLUMN id uuid NOT NULL DEFAULT gen_random_uuid(),
	ADD COLUMN kind text NOT NULL DEFAULT 'browser' CHECK (kind IN ('browser', 'app')),
	ADD COLUMN device text CHECK (device IS NULL OR char_length(device) BETWEEN 1 AND 64);
CREATE UNIQUE INDEX sessions_id ON sessions (id);

-- A sign-in the user approved in the browser, until the app exchanges its code. Only the SHA-256
-- of the code is stored, with the challenge the app has to answer.
CREATE TABLE app_sign_ins (
	code_hash text PRIMARY KEY,
	user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	challenge text NOT NULL,
	device text NOT NULL CHECK (char_length(device) BETWEEN 1 AND 64),
	expires_at timestamptz NOT NULL
);
CREATE INDEX app_sign_ins_expiry ON app_sign_ins (expires_at);
