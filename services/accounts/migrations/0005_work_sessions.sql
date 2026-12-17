-- Work sessions: a browser app's state that the shell saves for a signed-in user, to reopen on any
-- computer. The client makes the id. The state's JSON text lives in R2 under
-- users/<user id>/work-sessions/<session id>, and its size counts in users.storage_used.

CREATE TABLE work_sessions (
	id uuid PRIMARY KEY,
	user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	tool text NOT NULL,
	title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
	size bigint NOT NULL CHECK (size >= 0),
	created_at timestamptz NOT NULL DEFAULT now(),
	modified_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX work_sessions_user ON work_sessions (user_id, modified_at DESC);
