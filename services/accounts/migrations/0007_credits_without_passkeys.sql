-- Accounts sign in with Google or with an email address and a password (D74). An account that had
-- only a passkey has no way in any more and is removed with everything it holds. One that connected
-- Google takes the address of its Google account.

UPDATE users SET email = identities.email FROM identities
	WHERE identities.user_id = users.id AND users.email IS NULL
		AND NOT EXISTS (SELECT 1 FROM users other WHERE other.email = identities.email);
DELETE FROM users WHERE email IS NULL;
DROP TABLE passkeys;
DROP TABLE challenges;
DROP TABLE recovery_codes;
ALTER TABLE users ALTER COLUMN email SET NOT NULL;

-- Credits used (D73): one row for an account, a feature and the month it used them in, which starts
-- on the day of the month the account was made. `used` is in thousandths of a credit.
CREATE TABLE credit_use (
	user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	period date NOT NULL,
	feature text NOT NULL,
	used bigint NOT NULL CHECK (used >= 0),
	requests integer NOT NULL,
	PRIMARY KEY (user_id, period, feature)
);
DROP TABLE assistant_use;
