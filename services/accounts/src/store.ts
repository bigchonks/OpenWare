import type { Sql, TransactionSql } from "postgres";
import { newToken, sha256Hex } from "./crypto.ts";

export const STORAGE_LIMIT = 1024 ** 3;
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

export class QuotaError extends Error {}

type Row = Record<string, unknown>;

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
		await this.sql`DELETE FROM challenges WHERE expires_at < now()`;
		const [row] = await this.sql`
			INSERT INTO challenges (kind, challenge, user_id, pending_user_id, display_name, expires_at)
			VALUES (${kind}, ${challenge}, ${details.userId ?? null}, ${details.pendingUserId ?? null},
				${details.displayName ?? null}, now() + make_interval(secs => ${CHALLENGE_SECONDS}))
			RETURNING id`;
		return String(row?.id);
	}

	/** Removes and returns an unexpired challenge of this kind; a challenge works once. */
	async takeChallenge(id: string, kind: ChallengeKind): Promise<Challenge | null> {
		if (!/^[0-9a-f-]{36}$/.test(id)) return null;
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

	async createUser(id: string, displayName: string, passkey: NewPasskey): Promise<User> {
		return this.sql.begin(async (tx) => {
			const [row] = await tx`
				INSERT INTO users (id, display_name) VALUES (${id}, ${displayName}) RETURNING *`;
			await this.insertPasskey(tx, id, passkey);
			return toUser(row as Row);
		});
	}

	private async insertPasskey(tx: TransactionSql | Sql, userId: string, passkey: NewPasskey) {
		await tx`
			INSERT INTO passkeys (id, user_id, public_key, counter, transports)
			VALUES (${passkey.id}, ${userId}, ${passkey.publicKey}, ${passkey.counter},
				${passkey.transports})`;
	}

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
	 * removals at once cannot each see the other passkey and together remove both.
	 */
	async deletePasskey(userId: string, id: string): Promise<boolean> {
		return this.sql.begin(async (tx) => {
			await tx`SELECT 1 FROM users WHERE id = ${userId} FOR UPDATE`;
			const rows = await tx`
				DELETE FROM passkeys WHERE id = ${id} AND user_id = ${userId}
					AND (SELECT count(*) FROM passkeys WHERE user_id = ${userId}) > 1
				RETURNING id`;
			return rows.length === 1;
		});
	}

	async createSession(userId: string): Promise<string> {
		const token = newToken();
		await this.sql`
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
			for (const hash of hashes)
				await tx`INSERT INTO recovery_codes (code_hash, user_id) VALUES (${hash}, ${userId})`;
		});
	}

	/** Marks an unused code used and returns its user's id. */
	async useRecoveryCode(hash: string): Promise<string | null> {
		const [row] = await this.sql`
			UPDATE recovery_codes SET used_at = now()
			WHERE code_hash = ${hash} AND used_at IS NULL RETURNING user_id`;
		return row === undefined ? null : String(row.user_id);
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
		if (!/^[0-9a-f-]{36}$/.test(id)) return null;
		const [row] = await this.sql`SELECT * FROM files WHERE id = ${id} AND user_id = ${userId}`;
		return row === undefined ? null : toFile(row);
	}

	/**
	 * Saves a file within the user's storage limit. The user row stays locked while `write` stores
	 * the contents, so concurrent saves cannot together pass the limit. `id` replaces a file.
	 */
	async saveFile(
		userId: string,
		file: { id?: string; name: string; type: string; size: number },
		write: (id: string) => Promise<void>,
	): Promise<FileRecord | null> {
		return this.sql.begin(async (tx) => {
			const [user] = await tx`SELECT storage_used FROM users WHERE id = ${userId} FOR UPDATE`;
			let previous = 0;
			if (file.id !== undefined) {
				const [existing] = await tx`
					SELECT size FROM files WHERE id = ${file.id} AND user_id = ${userId}`;
				if (existing === undefined) return null;
				previous = Number(existing.size);
			}
			const used = Number(user?.storage_used ?? 0) - previous + file.size;
			if (used > STORAGE_LIMIT) throw new QuotaError("Cloud storage is full");
			const [row] =
				file.id === undefined
					? await tx`
						INSERT INTO files (user_id, name, type, size)
						VALUES (${userId}, ${file.name}, ${file.type}, ${file.size}) RETURNING *`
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

	async deleteFile(userId: string, id: string): Promise<boolean> {
		if (!/^[0-9a-f-]{36}$/.test(id)) return false;
		return this.sql.begin(async (tx) => {
			const [row] = await tx`
				DELETE FROM files WHERE id = ${id} AND user_id = ${userId} RETURNING size`;
			if (row === undefined) return false;
			await tx`
				UPDATE users SET storage_used = storage_used - ${Number(row.size)} WHERE id = ${userId}`;
			return true;
		});
	}
}
