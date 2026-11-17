-- Starting a session removes the expired ones, which this index finds.

CREATE INDEX sessions_expiry ON sessions (expires_at);
