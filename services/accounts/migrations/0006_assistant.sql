-- What the assistant cost for each account on each day (UTC), in millionths of a US dollar, which the
-- owner's daily limits are compared with. The settings, which hold the API key, are not here: they
-- are an object in the accounts bucket.

CREATE TABLE assistant_use (
	user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	day date NOT NULL,
	spent bigint NOT NULL CHECK (spent >= 0),
	requests integer NOT NULL,
	PRIMARY KEY (user_id, day)
);
CREATE INDEX assistant_use_day ON assistant_use (day);
