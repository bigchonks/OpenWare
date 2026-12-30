-- The files inside documents, such as the pictures and videos of a presentation. A work session's
-- state names them by path; each is stored once for an account, by the SHA-256 of what it holds,
-- however many sessions use it. Its size counts in users.storage_used. The contents are under
-- users/<user id>/session-files/<id>.

CREATE TABLE session_files (
	id uuid PRIMARY KEY,
	user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	hash text NOT NULL CHECK (hash ~ '^[0-9a-f]{64}$'),
	size bigint NOT NULL CHECK (size >= 0),
	created_at timestamptz NOT NULL DEFAULT now(),
	UNIQUE (user_id, hash)
);

CREATE TABLE session_file_uses (
	session_id uuid NOT NULL REFERENCES work_sessions (id) ON DELETE CASCADE,
	path text NOT NULL CHECK (char_length(path) BETWEEN 1 AND 1024),
	file_id uuid NOT NULL REFERENCES session_files (id) ON DELETE CASCADE,
	PRIMARY KEY (session_id, path)
);
CREATE INDEX session_file_uses_file ON session_file_uses (file_id);
