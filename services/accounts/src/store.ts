import postgres, { type Sql, type TransactionSql } from "postgres";
import { newToken, sha256Hex } from "./crypto.ts";

export const STORAGE_LIMIT = 1024 ** 3;
/** Files of any size count here, so empty files cannot fill an account without end. */
export const FILE_LIMIT = 10_000;
export const SESSION_SECONDS = 30 * 24 * 3600;
export const CHALLENGE_SECONDS = 300;

export type Plan = "free" | "suite";
export type ChallengeKind = "register" | "login" | "add-passkey";

export interface User {
	id: string;
	displayName: string;
	plan: Plan;
	storageUsed: number;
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

/** A save that would pass the account's storage limit or its file limit. */
export class QuotaError extends Error {
	readonly limit: "storage" | "files";

	constructor(limit: "storage" | "files") {
		super(limit === "storage" ? "Cloud storage is full" : "The account holds too many files");
		this.limit = limit;
	}
}

/** A passkey some account already holds. */
export class PasskeyTakenError extends Error {}

type Row = Record<string, unknown>;
type Query = Sql | TransactionSql;

const UNIQUE_VIOLATION = "23505";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function toUser(row: Row): User {
	return {
		id: String(row.id),
		displayName: String(row.display_name),
		plan: row.plan as Plan,
		storageUsed: Number(row.storage_used),
	};
}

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
			if (error instanceof postgres.PostgresError && error.code === UNIQUE_VIOLATION)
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
	 * Deletes a passkey unless it is the user's last one. The user row stays locked meanwhile, so two
	 * removals at once cannot each see the other passkey and together remove both. Removing a passkey
	 * also ends the user's sessions, except the one with the token `keep`, so a browser that signed
	 * in with the removed passkey does not stay signed in.
	 */
	async deletePasskey(userId: string, id: string, keep?: string): Promise<boolean> {
		const kept = keep === undefined ? null : await sha256Hex(keep);
		return this.sql.begin(async (tx) => {
			await this.lockUser(tx, userId);
			const rows = await tx`
				DELETE FROM passkeys WHERE id = ${id} AND user_id = ${userId}
					AND (SELECT count(*) FROM passkeys WHERE user_id = ${userId}) > 1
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
	 * session rows and starts a session itself. Only a removal locks a session row, so a skipped row
	 * is going away already, or, if that removal fails, is swept by a later sign-in once expired.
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
			WHERE sessions.token_hash = ${await sha256Hex(token)} AND sessions.expires_at > now()`;
		return row === undefined ? null : toUser(row);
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
}
