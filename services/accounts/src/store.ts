import postgres, { type Sql, type TransactionSql } from "postgres";
import { newToken, sha256Hex } from "./crypto.ts";

export const STORAGE_LIMIT = 1024 ** 3;
/** Files of any size count here, so empty files cannot fill an account without end. */
export const FILE_LIMIT = 10_000;
/** Work sessions one account keeps, whatever their size. */
export const WORK_SESSION_LIMIT = 1_000;
export const SESSION_SECONDS = 30 * 24 * 3600;
/** A session in use gets its full length back once this much of it has passed. */
const SESSION_RENEW_SECONDS = 24 * 3600;
export const CHALLENGE_SECONDS = 300;
/** How long the Openware app has to exchange the code of a sign-in the user approved. */
export const APP_SIGN_IN_SECONDS = 120;
/**
 * What a code starts with when it was approved for a desktop window. A token never holds a dot,
 * so a code is for the Openware app or for a window and never passes for the other.
 */
const WINDOW_CODE = "w.";
/** Computers one account keeps the Openware app signed in on. A further one ends the oldest. */
export const APP_SESSIONS = 20;
export const EMAIL_CODE_SECONDS = 600;
/** Guesses a code takes before it stops working. */
export const EMAIL_CODE_ATTEMPTS = 5;
/** Codes one address can be sent in an hour. */
export const EMAIL_CODES_PER_HOUR = 5;
/** Wrong passwords in a row, within PASSWORD_LOCK_SECONDS, after which an account takes no more. */
export const PASSWORD_ATTEMPTS = 5;
export const PASSWORD_LOCK_SECONDS = 15 * 60;

export type Plan = "free" | "openware";
export type ChallengeKind = "register" | "login" | "add-passkey";
export type EmailCodeKind = "sign-up" | "reset" | "email";
export type Provider = "google";

export interface User {
	id: string;
	displayName: string;
	plan: Plan;
	storageUsed: number;
	/** A verified address, lower-cased, or null for an account without one. */
	email: string | null;
	hasPassword: boolean;
}

/** What an emailed code was sent for. */
export interface EmailCode {
	email: string;
	userId: string | null;
	displayName: string | null;
	passwordHash: string | null;
}

/** The Openware app signed in on one computer. */
export interface AppSession {
	id: string;
	device: string;
	createdAt: string;
}

export interface Challenge {
	kind: ChallengeKind;
	challenge: string;
	userId: string | null;
	pendingUserId: string | null;
	displayName: string | null;
}

export interface Passkey {
	id: string;
	userId: string;
	publicKey: Uint8Array;
	counter: number;
	transports: string[];
	createdAt: number;
	lastUsedAt: number | null;
}

export interface NewPasskey {
	id: string;
	publicKey: Uint8Array;
	counter: number;
	transports: string[];
}

export interface FileRecord {
	id: string;
	name: string;
	type: string;
	size: number;
	modifiedAt: number;
}

/** A browser app's state the shell saved for the user; the state itself is kept in R2. */
export interface WorkSessionRecord {
	id: string;
	tool: string;
	title: string;
	size: number;
	createdAt: number;
	modifiedAt: number;
}

type Limit = "storage" | "files" | "work-sessions";

const QUOTA_MESSAGES: Record<Limit, string> = {
	storage: "Cloud storage is full",
	files: "The account holds too many files",
	"work-sessions": "The account holds too many work sessions",
};

/** A save that would pass the account's storage limit, its file limit or its work session limit. */
export class QuotaError extends Error {
	readonly limit: Limit;

	constructor(limit: Limit) {
		super(QUOTA_MESSAGES[limit]);
		this.limit = limit;
	}
}

/** A save of a work session under another tool than the one it was made in. */
export class ToolChangedError extends Error {}

/** A passkey some account already holds. */
export class PasskeyTakenError extends Error {}

/** An email address some account already holds. */
export class EmailTakenError extends Error {}

/** An identity another account holds, or a second identity of one provider for an account. */
export class IdentityTakenError extends Error {}

type Row = Record<string, unknown>;
type Query = Sql | TransactionSql;

const UNIQUE_VIOLATION = "23505";
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function toUser(row: Row): User {
	return {
		id: String(row.id),
		displayName: String(row.display_name),
		plan: row.plan as Plan,
		storageUsed: Number(row.storage_used),
		email: row.email == null ? null : String(row.email),
		hasPassword: row.password_hash != null,
	};
}

const isUniqueViolation = (error: unknown) =>
	error instanceof postgres.PostgresError && error.code === UNIQUE_VIOLATION;

function toPasskey(row: Row): Passkey {
	return {
		id: String(row.id),
		userId: String(row.user_id),
		publicKey: new Uint8Array(row.public_key as Uint8Array),
		counter: Number(row.counter),
		transports: row.transports as string[],
		createdAt: (row.created_at as Date).getTime(),
		lastUsedAt: row.last_used_at === null ? null : (row.last_used_at as Date).getTime(),
	};
}

function toFile(row: Row): FileRecord {
	return {
		id: String(row.id),
		name: String(row.name),
		type: String(row.type),
		size: Number(row.size),
		modifiedAt: (row.modified_at as Date).getTime(),
	};
}

function toWorkSession(row: Row): WorkSessionRecord {
	return {
		id: String(row.id),
		tool: String(row.tool),
		title: String(row.title),
		size: Number(row.size),
		createdAt: (row.created_at as Date).getTime(),
		modifiedAt: (row.modified_at as Date).getTime(),
	};
}

export class AccountStore {
	private readonly sql: Sql;

	constructor(sql: Sql) {
		this.sql = sql;
	}

	async createChallenge(
		kind: ChallengeKind,
		challenge: string,
		details: { userId?: string; pendingUserId?: string; displayName?: string } = {},
	): Promise<string> {
		const [row] = await this.sql`
			WITH gone AS (DELETE FROM challenges WHERE expires_at < now())
			INSERT INTO challenges (kind, challenge, user_id, pending_user_id, display_name, expires_at)
			VALUES (${kind}, ${challenge}, ${details.userId ?? null}, ${details.pendingUserId ?? null},
				${details.displayName ?? null}, now() + make_interval(secs => ${CHALLENGE_SECONDS}))
			RETURNING id`;
		return String(row?.id);
	}

	/** Removes and returns an unexpired challenge of this kind; a challenge works once. */
	async takeChallenge(id: string, kind: ChallengeKind): Promise<Challenge | null> {
		if (!UUID.test(id)) return null;
		const [row] = await this.sql`
			DELETE FROM challenges WHERE id = ${id} AND kind = ${kind} AND expires_at > now()
			RETURNING kind, challenge, user_id, pending_user_id, display_name`;
		if (row === undefined) return null;
		return {
			kind: row.kind as ChallengeKind,
			challenge: String(row.challenge),
			userId: row.user_id === null ? null : String(row.user_id),
			pendingUserId: row.pending_user_id === null ? null : String(row.pending_user_id),
			displayName: row.display_name === null ? null : String(row.display_name),
		};
	}

	/**
	 * Creates an account whole or not at all: the user, the passkey, the recovery codes with these
	 * hashes and a first session, whose token it returns. `replaces` is as for `createSession`.
	 */
	async createAccount(
		account: { id: string; displayName: string; passkey: NewPasskey; codeHashes: string[] },
		replaces?: string,
	): Promise<{ user: User; token: string }> {
		const { id, displayName, passkey, codeHashes } = account;
		return this.sql.begin(async (tx) => {
			const [row] = await tx`
				INSERT INTO users (id, display_name) VALUES (${id}, ${displayName}) RETURNING *`;
			await this.insertPasskey(tx, id, passkey);
			await this.insertRecoveryCodes(tx, id, codeHashes);
			return { user: toUser(row as Row), token: await this.insertSession(tx, id, replaces) };
		});
	}

	private async insertPasskey(sql: Query, userId: string, passkey: NewPasskey) {
		try {
			await sql`
				INSERT INTO passkeys (id, user_id, public_key, counter, transports)
				VALUES (${passkey.id}, ${userId}, ${passkey.publicKey}, ${passkey.counter},
					${passkey.transports})`;
		} catch (error) {
			if (isUniqueViolation(error))
				throw new PasskeyTakenError("The passkey is already registered");
			throw error;
		}
	}

	/** Adds a passkey to an account, or throws PasskeyTakenError when an account already holds it. */
	async addPasskey(userId: string, passkey: NewPasskey): Promise<void> {
		await this.insertPasskey(this.sql, userId, passkey);
	}

	async user(id: string): Promise<User | null> {
		const [row] = await this.sql`SELECT * FROM users WHERE id = ${id}`;
		return row === undefined ? null : toUser(row);
	}

	async userByEmail(email: string): Promise<User | null> {
		const [row] = await this.sql`SELECT * FROM users WHERE email = ${email}`;
		return row === undefined ? null : toUser(row);
	}

	/**
	 * The account an address signs in to, with its password hash, and whether it takes no password
	 * for now because too many wrong ones came in a row.
	 */
	async passwordAccount(
		email: string,
	): Promise<{ user: User; hash: string | null; locked: boolean } | null> {
		const [row] = await this.sql`
			SELECT *, (password_failures >= ${PASSWORD_ATTEMPTS} AND password_failed_at >
				now() - make_interval(secs => ${PASSWORD_LOCK_SECONDS})) AS locked
			FROM users WHERE email = ${email}`;
		if (row === undefined) return null;
		return {
			user: toUser(row),
			hash: row.password_hash == null ? null : String(row.password_hash),
			locked: row.locked === true,
		};
	}

	/** Counts a wrong password. A count whose last one is older than the lock starts over. */
	async passwordFailed(userId: string): Promise<void> {
		await this.sql`
			UPDATE users SET password_failed_at = now(), password_failures = CASE
				WHEN password_failed_at > now() - make_interval(secs => ${PASSWORD_LOCK_SECONDS})
				THEN password_failures + 1 ELSE 1 END
			WHERE id = ${userId}`;
	}

	async passwordSucceeded(userId: string): Promise<void> {
		await this.sql`
			UPDATE users SET password_failures = 0 WHERE id = ${userId} AND password_failures > 0`;
	}

	/**
	 * Records a code sent to an address and returns its id, or null when the address was sent
	 * EMAIL_CODES_PER_HOUR codes in the last hour. Earlier codes of the same kind for the address
	 * stop working. Without a `codeHash` the row only counts: no code completes it.
	 */
	async createEmailCode(
		kind: EmailCodeKind,
		email: string,
		details: {
			codeHash: string | null;
			userId?: string;
			displayName?: string;
			passwordHash?: string;
		},
	): Promise<string | null> {
		return this.sql.begin(async (tx) => {
			await tx`DELETE FROM email_codes WHERE created_at < now() - interval '1 hour'`;
			const [sent] = await tx`SELECT count(*) AS sent FROM email_codes WHERE email = ${email}`;
			if (Number(sent?.sent ?? 0) >= EMAIL_CODES_PER_HOUR) return null;
			await tx`
				UPDATE email_codes SET code_hash = NULL, password_hash = NULL
				WHERE email = ${email} AND kind = ${kind}`;
			const [row] = await tx`
				INSERT INTO email_codes
					(kind, email, code_hash, user_id, display_name, password_hash, expires_at)
				VALUES (${kind}, ${email}, ${details.codeHash}, ${details.userId ?? null},
					${details.displayName ?? null}, ${details.passwordHash ?? null},
					now() + make_interval(secs => ${EMAIL_CODE_SECONDS}))
				RETURNING id`;
			return String(row?.id);
		});
	}

	/**
	 * Checks a code against the one sent. The right code is spent and its details returned. A wrong
	 * one counts as an attempt and answers "wrong", as does every code for a request that none
	 * completes. Null stands for a code that is unknown, expired or out of attempts.
	 */
	async takeEmailCode(
		id: string,
		kind: EmailCodeKind,
		codeHash: string,
	): Promise<EmailCode | "wrong" | null> {
		if (!UUID.test(id)) return null;
		return this.sql.begin(async (tx) => {
			const [row] = await tx`
				UPDATE email_codes SET attempts = attempts + 1
				WHERE id = ${id} AND kind = ${kind} AND expires_at > now()
					AND attempts < ${EMAIL_CODE_ATTEMPTS}
				RETURNING *`;
			if (row === undefined) return null;
			if (row.code_hash !== codeHash) return "wrong";
			// The row stays, without its code, so it still counts towards the address's hourly limit.
			await tx`UPDATE email_codes SET code_hash = NULL, password_hash = NULL WHERE id = ${id}`;
			return {
				email: String(row.email),
				userId: row.user_id === null ? null : String(row.user_id),
				displayName: row.display_name === null ? null : String(row.display_name),
				passwordHash: row.password_hash === null ? null : String(row.password_hash),
			};
		});
	}

	/**
	 * Creates an account that signs in with an address and a password, with a first session.
	 * Throws EmailTakenError when an account already holds the address.
	 */
	async createEmailAccount(
		account: { displayName: string; email: string; passwordHash: string },
		replaces?: string,
	): Promise<{ user: User; token: string }> {
		const { displayName, email, passwordHash } = account;
		try {
			return await this.sql.begin(async (tx) => {
				const [row] = await tx`
					INSERT INTO users (display_name, email, password_hash)
					VALUES (${displayName}, ${email}, ${passwordHash}) RETURNING *`;
				const user = toUser(row as Row);
				return { user, token: await this.insertSession(tx, user.id, replaces) };
			});
		} catch (error) {
			if (isUniqueViolation(error)) throw new EmailTakenError("The address has an account");
			throw error;
		}
	}

	/**
	 * Sets an account's password and ends its sessions, except the one with the token `keep`: a
	 * browser that knew the old password does not stay signed in.
	 */
	async setPassword(userId: string, passwordHash: string, keep?: string): Promise<void> {
		const kept = keep === undefined ? null : await sha256Hex(keep);
		await this.sql.begin(async (tx) => {
			await tx`
				UPDATE users SET password_hash = ${passwordHash}, password_failures = 0
				WHERE id = ${userId}`;
			await tx`
				DELETE FROM sessions WHERE user_id = ${userId} AND token_hash IS DISTINCT FROM ${kept}`;
		});
	}

	/**
	 * Sets a new password after a reset: ends every session of the account and starts one, whose
	 * token it returns with the user. Null when the account is gone.
	 */
	async resetPassword(
		userId: string,
		passwordHash: string,
		replaces?: string,
	): Promise<{ user: User; token: string } | null> {
		return this.sql.begin(async (tx) => {
			const [row] = await tx`
				UPDATE users SET password_hash = ${passwordHash}, password_failures = 0
				WHERE id = ${userId} RETURNING *`;
			if (row === undefined) return null;
			await tx`DELETE FROM sessions WHERE user_id = ${userId}`;
			return { user: toUser(row), token: await this.insertSession(tx, userId, replaces) };
		});
	}

	/** Gives an account a verified address. Throws EmailTakenError when another account holds it. */
	async setEmail(userId: string, email: string): Promise<void> {
		try {
			await this.sql`UPDATE users SET email = ${email} WHERE id = ${userId}`;
		} catch (error) {
			if (isUniqueViolation(error)) throw new EmailTakenError("The address has an account");
			throw error;
		}
	}

	async identityUser(provider: Provider, subject: string): Promise<User | null> {
		const [row] = await this.sql`
			SELECT users.* FROM identities JOIN users ON users.id = identities.user_id
			WHERE identities.provider = ${provider} AND identities.subject = ${subject}`;
		return row === undefined ? null : toUser(row);
	}

	/** The address of the identity an account holds with a provider, or null when it holds none. */
	async identityEmail(userId: string, provider: Provider): Promise<string | null> {
		const [row] = await this.sql`
			SELECT email FROM identities WHERE user_id = ${userId} AND provider = ${provider}`;
		return row === undefined ? null : String(row.email);
	}

	private async insertIdentity(
		sql: Query,
		userId: string,
		identity: { provider: Provider; subject: string; email: string },
	): Promise<void> {
		try {
			await sql`
				INSERT INTO identities (provider, subject, user_id, email)
				VALUES (${identity.provider}, ${identity.subject}, ${userId}, ${identity.email})`;
		} catch (error) {
			if (isUniqueViolation(error)) throw new IdentityTakenError("The identity is in use");
			throw error;
		}
	}

	/**
	 * Lets an identity sign in to an account. Throws IdentityTakenError when an account already
	 * holds it, or when this account holds another identity of the provider.
	 */
	async linkIdentity(
		userId: string,
		identity: { provider: Provider; subject: string; email: string },
	): Promise<void> {
		await this.insertIdentity(this.sql, userId, identity);
	}

	/**
	 * Creates an account for an identity, with its verified address and a first session. Throws
	 * EmailTakenError when an account already holds the address.
	 */
	async createIdentityAccount(
		account: { displayName: string; provider: Provider; subject: string; email: string },
		replaces?: string,
	): Promise<{ user: User; token: string }> {
		const { displayName, email } = account;
		return this.sql.begin(async (tx) => {
			let row: Row | undefined;
			try {
				[row] = await tx`
					INSERT INTO users (display_name, email) VALUES (${displayName}, ${email}) RETURNING *`;
			} catch (error) {
				if (isUniqueViolation(error)) throw new EmailTakenError("The address has an account");
				throw error;
			}
			const user = toUser(row as Row);
			await this.insertIdentity(tx, user.id, account);
			return { user, token: await this.insertSession(tx, user.id, replaces) };
		});
	}

	/**
	 * Removes an account's identity with a provider unless it is the last way to sign in: a passkey
	 * or a password has to remain. Answers whether it removed one.
	 */
	async deleteIdentity(userId: string, provider: Provider): Promise<boolean> {
		return this.sql.begin(async (tx) => {
			await this.lockUser(tx, userId);
			const rows = await tx`
				DELETE FROM identities WHERE user_id = ${userId} AND provider = ${provider} AND (
					EXISTS (SELECT 1 FROM passkeys WHERE user_id = ${userId})
					OR EXISTS (SELECT 1 FROM users WHERE id = ${userId} AND password_hash IS NOT NULL)
				)
				RETURNING subject`;
			return rows.length > 0;
		});
	}

	async passkey(id: string): Promise<Passkey | null> {
		const [row] = await this.sql`SELECT * FROM passkeys WHERE id = ${id}`;
		return row === undefined ? null : toPasskey(row);
	}

	async passkeys(userId: string): Promise<Passkey[]> {
		const rows = await this.sql`
			SELECT * FROM passkeys WHERE user_id = ${userId} ORDER BY created_at`;
		return rows.map(toPasskey);
	}

	async usePasskey(id: string, counter: number): Promise<void> {
		await this.sql`
			UPDATE passkeys SET counter = ${counter}, last_used_at = now() WHERE id = ${id}`;
	}

	/**
	 * Deletes a passkey unless it is the user's last way to sign in: another passkey, a password or
	 * a Google identity has to remain. The user row stays locked meanwhile, so two removals at once
	 * cannot each see the other way and together remove both. Removing a passkey
	 * also ends the user's sessions, except the one with the token `keep`, so a browser that signed
	 * in with the removed passkey does not stay signed in.
	 */
	async deletePasskey(userId: string, id: string, keep?: string): Promise<boolean> {
		const kept = keep === undefined ? null : await sha256Hex(keep);
		return this.sql.begin(async (tx) => {
			await this.lockUser(tx, userId);
			const rows = await tx`
				DELETE FROM passkeys WHERE id = ${id} AND user_id = ${userId} AND (
					(SELECT count(*) FROM passkeys WHERE user_id = ${userId}) > 1
					OR EXISTS (SELECT 1 FROM users WHERE id = ${userId} AND password_hash IS NOT NULL)
					OR EXISTS (SELECT 1 FROM identities WHERE user_id = ${userId})
				)
				RETURNING id`;
			if (rows.length === 0) return false;
			await tx`
				DELETE FROM sessions WHERE user_id = ${userId} AND token_hash IS DISTINCT FROM ${kept}`;
			return true;
		});
	}

	/**
	 * Locks the user row for the transaction and returns the storage in use. The lock makes the
	 * user's saves, deletes and passkey removals wait for each other, but not rows that only refer
	 * to the user, such as a new session.
	 */
	private async lockUser(tx: TransactionSql, userId: string): Promise<number> {
		const [user] = await tx`
			SELECT storage_used FROM users WHERE id = ${userId} FOR NO KEY UPDATE`;
		return Number(user?.storage_used ?? 0);
	}

	/**
	 * Starts a session and returns its token. Expired sessions are removed on the way, and so is the
	 * session with the token `replaces`: the one the browser held before it signed in again.
	 */
	async createSession(userId: string, replaces?: string): Promise<string> {
		return this.insertSession(this.sql, userId, replaces);
	}

	/**
	 * The removal never waits for a row lock, so it cannot deadlock with a transaction that holds
	 * session rows and starts a session itself. A skipped row is being removed or renewed by another
	 * request; one that stays is swept by a later sign-in once expired.
	 */
	private async insertSession(sql: Query, userId: string, replaces?: string): Promise<string> {
		const token = newToken();
		const replaced = replaces === undefined ? null : await sha256Hex(replaces);
		await sql`
			WITH gone AS (
				DELETE FROM sessions WHERE token_hash IN (
					SELECT token_hash FROM sessions
					WHERE expires_at < now() OR token_hash = ${replaced}
					FOR UPDATE SKIP LOCKED
				)
			)
			INSERT INTO sessions (token_hash, user_id, expires_at)
			VALUES (${await sha256Hex(token)}, ${userId},
				now() + make_interval(secs => ${SESSION_SECONDS}))`;
		return token;
	}

	async sessionUser(token: string): Promise<User | null> {
		const [row] = await this.sql`
			SELECT users.* FROM sessions JOIN users ON users.id = sessions.user_id
			WHERE sessions.token_hash = ${await sha256Hex(token)} AND sessions.expires_at > now()
				AND sessions.kind = 'browser'`;
		return row === undefined ? null : toUser(row);
	}

	/** The user of a session of the Openware app. A browser's session is none: each kind stays its own. */
	async appSessionUser(token: string): Promise<User | null> {
		const [row] = await this.sql`
			SELECT users.* FROM sessions JOIN users ON users.id = sessions.user_id
			WHERE sessions.token_hash = ${await sha256Hex(token)} AND sessions.expires_at > now()
				AND sessions.kind = 'app'`;
		return row === undefined ? null : toUser(row);
	}

	/**
	 * Records that the user approved signing the Openware app in on `device` and returns the code the
	 * app exchanges. `challenge` is what the app has to answer with the code.
	 */
	async createAppSignIn(
		userId: string,
		challenge: string,
		device: string,
		forWindow = false,
	): Promise<string> {
		const code = `${forWindow ? WINDOW_CODE : ""}${newToken()}`;
		await this.sql`
			WITH gone AS (DELETE FROM app_sign_ins WHERE expires_at < now())
			INSERT INTO app_sign_ins (code_hash, user_id, challenge, device, expires_at)
			VALUES (${await sha256Hex(code)}, ${userId}, ${challenge}, ${device},
				now() + make_interval(secs => ${APP_SIGN_IN_SECONDS}))`;
		return code;
	}

	/**
	 * Uses up an approved sign-in's code. When it is in time and `challenge` is the one it was
	 * approved with, starts the app's session and returns its token. A code works once, whatever
	 * came with it. An account keeps its newest APP_SESSIONS app sessions.
	 */
	async redeemAppSignIn(
		code: string,
		challenge: string,
	): Promise<{ token: string; user: User } | null> {
		const codeHash = await sha256Hex(code);
		const token = newToken();
		const tokenHash = await sha256Hex(token);
		return this.sql.begin(async (tx) => {
			const [approved] = await tx`
				DELETE FROM app_sign_ins WHERE code_hash = ${codeHash}
				RETURNING user_id, challenge, device, expires_at > now() AS in_time`;
			if (approved === undefined || !approved.in_time || approved.challenge !== challenge)
				return null;
			if (code.startsWith(WINDOW_CODE)) return null;
			await tx`
				INSERT INTO sessions (token_hash, user_id, expires_at, kind, device)
				VALUES (${tokenHash}, ${approved.user_id},
					now() + make_interval(secs => ${SESSION_SECONDS}), 'app', ${approved.device})`;
			await tx`
				DELETE FROM sessions WHERE id IN (
					SELECT id FROM sessions WHERE user_id = ${approved.user_id} AND kind = 'app'
					ORDER BY created_at DESC, id OFFSET ${APP_SESSIONS})`;
			const [user] = await tx`SELECT * FROM users WHERE id = ${approved.user_id}`;
			return user === undefined ? null : { token, user: toUser(user) };
		});
	}

	/**
	 * Uses up a code that was approved for a desktop window. A window is a browser of its own, so
	 * it gets a browser's session. `replaces` is as for `createSession`.
	 */
	async redeemWindowSignIn(
		code: string,
		challenge: string,
		replaces?: string,
	): Promise<{ token: string; user: User } | null> {
		const codeHash = await sha256Hex(code);
		return this.sql.begin(async (tx) => {
			const [approved] = await tx`
				DELETE FROM app_sign_ins WHERE code_hash = ${codeHash}
				RETURNING user_id, challenge, expires_at > now() AS in_time`;
			if (approved === undefined || !approved.in_time || approved.challenge !== challenge)
				return null;
			if (!code.startsWith(WINDOW_CODE)) return null;
			const [user] = await tx`SELECT * FROM users WHERE id = ${approved.user_id}`;
			if (user === undefined) return null;
			const token = await this.insertSession(tx, String(approved.user_id), replaces);
			return { token, user: toUser(user) };
		});
	}

	/** Where the Openware app is signed in to the account, newest first. */
	async appSessions(userId: string): Promise<AppSession[]> {
		const rows = await this.sql`
			SELECT id, device, created_at FROM sessions
			WHERE user_id = ${userId} AND kind = 'app' AND expires_at > now()
			ORDER BY created_at DESC, id`;
		return rows.map((row) => ({
			id: String(row.id),
			device: String(row.device),
			createdAt: (row.created_at as Date).toISOString(),
		}));
	}

	/** Signs the Openware app out on one computer. Answers whether the account had that session. */
	async deleteAppSession(userId: string, id: string): Promise<boolean> {
		if (!UUID.test(id)) return false;
		const rows = await this.sql`
			DELETE FROM sessions WHERE id = ${id} AND user_id = ${userId} AND kind = 'app'
			RETURNING id`;
		return rows.length > 0;
	}

	/**
	 * Gives a session its full length back once SESSION_RENEW_SECONDS of it have passed, so an
	 * account in use stays signed in. Answers whether it did: the browser then needs the cookie
	 * again, with the new lifetime.
	 */
	async renewSession(token: string): Promise<boolean> {
		const renewable = SESSION_SECONDS - SESSION_RENEW_SECONDS;
		const rows = await this.sql`
			UPDATE sessions SET expires_at = now() + make_interval(secs => ${SESSION_SECONDS})
			WHERE token_hash = ${await sha256Hex(token)} AND expires_at > now()
				AND expires_at < now() + make_interval(secs => ${renewable})
			RETURNING token_hash`;
		return rows.length > 0;
	}

	async deleteSession(token: string): Promise<void> {
		await this.sql`DELETE FROM sessions WHERE token_hash = ${await sha256Hex(token)}`;
	}

	/** Replaces every recovery code of the user with these hashes. */
	async replaceRecoveryCodes(userId: string, hashes: string[]): Promise<void> {
		await this.sql.begin(async (tx) => {
			await tx`DELETE FROM recovery_codes WHERE user_id = ${userId}`;
			await this.insertRecoveryCodes(tx, userId, hashes);
		});
	}

	private async insertRecoveryCodes(tx: TransactionSql, userId: string, hashes: string[]) {
		await tx`
			INSERT INTO recovery_codes (code_hash, user_id) SELECT unnest(${hashes}::text[]), ${userId}`;
	}

	/**
	 * Signs in with an unused recovery code: marks it used, ends every session of its user and starts
	 * a new one, all or nothing, so a failure never spends the code. Returns null for any other code.
	 * `replaces` is as for `createSession`: the browser may hold a session of another account.
	 */
	async recoverSession(
		hash: string,
		replaces?: string,
	): Promise<{ user: User; token: string } | null> {
		return this.sql.begin(async (tx) => {
			const [code] = await tx`
				UPDATE recovery_codes SET used_at = now()
				WHERE code_hash = ${hash} AND used_at IS NULL RETURNING user_id`;
			if (code === undefined) return null;
			const userId = String(code.user_id);
			const [row] = await tx`SELECT * FROM users WHERE id = ${userId}`;
			await tx`DELETE FROM sessions WHERE user_id = ${userId}`;
			return {
				user: toUser(row as Row),
				token: await this.insertSession(tx, userId, replaces),
			};
		});
	}

	async recoveryCodesLeft(userId: string): Promise<number> {
		const [row] = await this.sql`
			SELECT count(*) AS left FROM recovery_codes WHERE user_id = ${userId} AND used_at IS NULL`;
		return Number(row?.left ?? 0);
	}

	async files(userId: string): Promise<FileRecord[]> {
		const rows = await this.sql`
			SELECT * FROM files WHERE user_id = ${userId} ORDER BY modified_at DESC`;
		return rows.map(toFile);
	}

	async file(userId: string, id: string): Promise<FileRecord | null> {
		if (!UUID.test(id)) return null;
		const [row] = await this.sql`SELECT * FROM files WHERE id = ${id} AND user_id = ${userId}`;
		return row === undefined ? null : toFile(row);
	}

	/**
	 * Saves a file within the user's storage and file limits. The user row stays locked while `write`
	 * stores the contents, so concurrent saves cannot together pass a limit. `id` replaces a file,
	 * and null is the answer when the user has no such file. A new file gets the id `newId` when
	 * its contents were stored under that id beforehand.
	 */
	async saveFile(
		userId: string,
		file: { id?: string; newId?: string; name: string; type: string; size: number },
		write: (id: string) => Promise<void>,
	): Promise<FileRecord | null> {
		if (file.id !== undefined && !UUID.test(file.id)) return null;
		return this.sql.begin(async (tx) => {
			const stored = await this.lockUser(tx, userId);
			let previous = 0;
			if (file.id !== undefined) {
				const [existing] = await tx`
					SELECT size FROM files WHERE id = ${file.id} AND user_id = ${userId}`;
				if (existing === undefined) return null;
				previous = Number(existing.size);
			} else {
				const [held] = await tx`SELECT count(*) AS files FROM files WHERE user_id = ${userId}`;
				if (Number(held?.files ?? 0) >= FILE_LIMIT) throw new QuotaError("files");
			}
			const used = stored - previous + file.size;
			if (used > STORAGE_LIMIT) throw new QuotaError("storage");
			const [row] =
				file.id === undefined
					? await tx`
						INSERT INTO files (id, user_id, name, type, size)
						VALUES (${file.newId ?? crypto.randomUUID()}, ${userId}, ${file.name}, ${file.type},
							${file.size})
						RETURNING *`
					: await tx`
						UPDATE files SET name = ${file.name}, type = ${file.type}, size = ${file.size},
							modified_at = now()
						WHERE id = ${file.id} RETURNING *`;
			await tx`UPDATE users SET storage_used = ${used} WHERE id = ${userId}`;
			const saved = toFile(row as Row);
			await write(saved.id);
			return saved;
		});
	}

	/**
	 * Deletes a file and gives its storage back. `remove` deletes the contents before the record is
	 * gone for good, so when it fails the record stays and the file can be deleted again. The user
	 * row is locked first, as in `saveFile`, so a save and a delete of one file never wait for each
	 * other in a circle.
	 */
	async deleteFile(
		userId: string,
		id: string,
		remove: (id: string) => Promise<void>,
	): Promise<boolean> {
		if (!UUID.test(id)) return false;
		return this.sql.begin(async (tx) => {
			await this.lockUser(tx, userId);
			const [row] = await tx`
				DELETE FROM files WHERE id = ${id} AND user_id = ${userId} RETURNING size`;
			if (row === undefined) return false;
			await tx`
				UPDATE users SET storage_used = storage_used - ${Number(row.size)} WHERE id = ${userId}`;
			await remove(id);
			return true;
		});
	}

	/** What the assistant cost today, in millionths of a US dollar: for this user and for all. */
	async assistantSpent(userId: string): Promise<{ person: number; everyone: number }> {
		const [row] = await this.sql`
			SELECT coalesce(sum(spent), 0) AS everyone,
				coalesce(sum(spent) FILTER (WHERE user_id = ${userId}), 0) AS person
			FROM assistant_use WHERE day = (now() AT TIME ZONE 'utc')::date`;
		return { person: Number(row?.person ?? 0), everyone: Number(row?.everyone ?? 0) };
	}

	async addAssistantUse(userId: string, spent: number): Promise<void> {
		await this.sql`
			INSERT INTO assistant_use (user_id, day, spent, requests)
			VALUES (${userId}, (now() AT TIME ZONE 'utc')::date, ${spent}, 1)
			ON CONFLICT (user_id, day) DO UPDATE
				SET spent = assistant_use.spent + excluded.spent, requests = assistant_use.requests + 1`;
	}

	async workSessions(userId: string): Promise<WorkSessionRecord[]> {
		const rows = await this.sql`
			SELECT * FROM work_sessions WHERE user_id = ${userId} ORDER BY modified_at DESC`;
		return rows.map(toWorkSession);
	}

	async workSession(userId: string, id: string): Promise<WorkSessionRecord | null> {
		if (!UUID.test(id)) return null;
		const [row] = await this.sql`
			SELECT * FROM work_sessions WHERE id = ${id} AND user_id = ${userId}`;
		return row === undefined ? null : toWorkSession(row);
	}

	/**
	 * Creates the work session `id` or replaces it, within the user's storage and work session
	 * limits, as `saveFile` does, with `write` storing the state while the user row is locked. Null
	 * when another user's session has the id. Throws ToolChangedError when the session was made in
	 * another tool.
	 */
	async saveWorkSession(
		userId: string,
		session: { id: string; tool: string; title: string; size: number },
		write: (id: string) => Promise<void>,
	): Promise<{ session: WorkSessionRecord; created: boolean } | null> {
		if (!UUID.test(session.id)) return null;
		try {
			return await this.sql.begin(async (tx) => {
				const stored = await this.lockUser(tx, userId);
				const [existing] = await tx`
					SELECT user_id, tool, size FROM work_sessions WHERE id = ${session.id}`;
				if (existing === undefined) {
					const [held] = await tx`
						SELECT count(*) AS held FROM work_sessions WHERE user_id = ${userId}`;
					if (Number(held?.held ?? 0) >= WORK_SESSION_LIMIT) throw new QuotaError("work-sessions");
				} else if (String(existing.user_id) !== userId) return null;
				else if (existing.tool !== session.tool)
					throw new ToolChangedError("The session belongs to another tool");
				const used = stored - Number(existing?.size ?? 0) + session.size;
				if (used > STORAGE_LIMIT) throw new QuotaError("storage");
				const [row] =
					existing === undefined
						? await tx`
							INSERT INTO work_sessions (id, user_id, tool, title, size)
							VALUES (${session.id}, ${userId}, ${session.tool}, ${session.title}, ${session.size})
							RETURNING *`
						: await tx`
							UPDATE work_sessions SET title = ${session.title}, size = ${session.size},
								modified_at = now()
							WHERE id = ${session.id} RETURNING *`;
				await tx`UPDATE users SET storage_used = ${used} WHERE id = ${userId}`;
				await write(session.id);
				return { session: toWorkSession(row as Row), created: existing === undefined };
			});
		} catch (error) {
			// Another user created a session with this id at the same moment.
			if (isUniqueViolation(error)) return null;
			throw error;
		}
	}

	/** Deletes a work session and gives its storage back, as `deleteFile` does for a file. */
	async deleteWorkSession(
		userId: string,
		id: string,
		remove: (id: string) => Promise<void>,
	): Promise<boolean> {
		if (!UUID.test(id)) return false;
		return this.sql.begin(async (tx) => {
			await this.lockUser(tx, userId);
			const [row] = await tx`
				DELETE FROM work_sessions WHERE id = ${id} AND user_id = ${userId} RETURNING size`;
			if (row === undefined) return false;
			await tx`
				UPDATE users SET storage_used = storage_used - ${Number(row.size)} WHERE id = ${userId}`;
			await remove(id);
			return true;
		});
	}
}
