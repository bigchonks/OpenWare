-- Who can open a document besides its owner: people invited by address, who need no account yet, and
-- anyone with its link. `role` is what they may do; until people can edit together it is always
-- 'view'. The link's token is kept as it is, so that the owner can copy the same link again.

CREATE TABLE session_invites (
	session_id uuid NOT NULL REFERENCES work_sessions (id) ON DELETE CASCADE,
	email text NOT NULL CHECK (char_length(email) BETWEEN 3 AND 254),
	role text NOT NULL DEFAULT 'view' CHECK (role IN ('view', 'edit')),
	created_at timestamptz NOT NULL DEFAULT now(),
	PRIMARY KEY (session_id, email)
);
CREATE INDEX session_invites_email ON session_invites (email);

CREATE TABLE session_links (
	session_id uuid PRIMARY KEY REFERENCES work_sessions (id) ON DELETE CASCADE,
	token text NOT NULL UNIQUE,
	role text NOT NULL DEFAULT 'view' CHECK (role IN ('view', 'edit')),
	created_at timestamptz NOT NULL DEFAULT now()
);

-- The invitations each account sent on its last day of sending, so nobody can send spam with them.
CREATE TABLE invitations_sent (
	user_id uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
	day date NOT NULL,
	sent integer NOT NULL
);
