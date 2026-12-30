import type { Sql, TransactionSql } from "postgres";
import { isUniqueViolation, UUID } from "./database.ts";
import type { Locked } from "./folder-store.ts";
import { QuotaError, STORAGE_LIMIT, WORK_SESSION_LIMIT } from "./limits.ts";

/** A browser app's state the shell saved for the user; the state itself is kept with the files. */
export interface WorkSessionRecord {
	id: string;
	tool: string;
	title: string;
	/** The storage it takes, with the files in it. */
	size: number;
	createdAt: number;
	modifiedAt: number;
	/** Whether anyone else can open it. */
	shared: boolean;
}

/** A file inside a document: where the state has it, and what it holds. */
export interface SessionFile {
	path: string;
	/** The SHA-256 of its contents, in hexadecimal. */
	hash: string;
	size: number;
}

/** A file as it is stored, once for the account. */
interface HeldFile {
	id: string;
	size: number;
}

export interface SavedWorkSession {
	session: WorkSessionRecord;
	created: boolean;
	/** The hashes of the state's files that the account does not have. */
	missing: string[];
	/** The files no session uses any more, by id, whose contents are to be deleted. */
	unused: string[];
}

/** A save of a work session under another tool than the one it was made in. */
export class ToolChangedError extends Error {}

type Row = Record<string, unknown>;

const toWorkSession = (row: Row): WorkSessionRecord => ({
	id: String(row.id),
	tool: String(row.tool),
	title: String(row.title),
	size: Number(row.size) + Number(row.files_size ?? 0),
	createdAt: (row.created_at as Date).getTime(),
	modifiedAt: (row.modified_at as Date).getTime(),
	shared: row.shared === true,
});

/** Changes the storage the user has in use by `bytes`. */
const use = (tx: TransactionSql, userId: string, bytes: number) =>
	tx`UPDATE users SET storage_used = storage_used + ${bytes} WHERE id = ${userId}`;

/** Forgets the files no session uses, gives their storage back and answers their ids. */
async function dropUnused(tx: TransactionSql, userId: string): Promise<string[]> {
	const gone = await tx`
		DELETE FROM session_files WHERE user_id = ${userId}
			AND NOT EXISTS (SELECT 1 FROM session_file_uses WHERE file_id = session_files.id)
		RETURNING id, size`;
	if (gone.length > 0) {
		await use(tx, userId, -gone.reduce((sum, file) => sum + Number(file.size), 0));
	}
	return gone.map((file) => String(file.id));
}

/** Work sessions and the files inside them. */
export class SessionStore {
	private readonly sql: Sql;
	private readonly locked: Locked;

	constructor(sql: Sql, locked: Locked) {
		this.sql = sql;
		this.locked = locked;
	}

	private read(sql: Sql | TransactionSql, userId: string, id: string | null) {
		return sql`
			SELECT work_sessions.*, (
				SELECT sum(session_files.size) FROM session_files WHERE id IN (
					SELECT file_id FROM session_file_uses WHERE session_id = work_sessions.id)
			) AS files_size, (
				EXISTS (SELECT 1 FROM session_links WHERE session_id = work_sessions.id)
				OR EXISTS (SELECT 1 FROM session_invites WHERE session_id = work_sessions.id)
			) AS shared
			FROM work_sessions WHERE user_id = ${userId} ${id === null ? sql`` : sql`AND id = ${id}`}
			ORDER BY modified_at DESC`;
	}

	async all(userId: string): Promise<WorkSessionRecord[]> {
		return (await this.read(this.sql, userId, null)).map(toWorkSession);
	}

	async one(userId: string, id: string): Promise<WorkSessionRecord | null> {
		if (!UUID.test(id)) return null;
		const [row] = await this.read(this.sql, userId, id);
		return row === undefined ? null : toWorkSession(row);
	}

	/** A session and the id of the user it belongs to. */
	async withOwner(id: string): Promise<{ ownerId: string; session: WorkSessionRecord } | null> {
		if (!UUID.test(id)) return null;
		const [row] = await this.sql`SELECT user_id FROM work_sessions WHERE id = ${id}`;
		if (row === undefined) return null;
		const ownerId = String(row.user_id);
		const session = await this.one(ownerId, id);
		return session === null ? null : { ownerId, session };
	}

	/** The files of a session that the account has. */
	async files(id: string): Promise<SessionFile[]> {
		const rows = await this.sql`
			SELECT path, hash, size FROM session_file_uses
			JOIN session_files ON session_files.id = file_id
			WHERE session_id = ${id} ORDER BY path`;
		return rows.map((row) => ({
			path: String(row.path),
			hash: String(row.hash),
			size: Number(row.size),
		}));
	}

	/** The files of every session of the user, by the session's id. */
	async allFiles(userId: string): Promise<Map<string, { id: string; path: string }[]>> {
		const rows = await this.sql`
			SELECT session_id, path, file_id FROM session_file_uses
			JOIN work_sessions ON work_sessions.id = session_id
			WHERE user_id = ${userId} ORDER BY path`;
		const files = new Map<string, { id: string; path: string }[]>();
		for (const row of rows) {
			const session = String(row.session_id);
			const file = { id: String(row.file_id), path: String(row.path) };
			files.set(session, [...(files.get(session) ?? []), file]);
		}
		return files;
	}

	/** The user's file that holds what `hash` stands for. */
	async file(userId: string, hash: string): Promise<HeldFile | null> {
		const [row] = await this.sql`
			SELECT id, size FROM session_files WHERE user_id = ${userId} AND hash = ${hash}`;
		return row === undefined ? null : { id: String(row.id), size: Number(row.size) };
	}

	/** The file of one session that holds what `hash` stands for. */
	async fileOf(sessionId: string, hash: string): Promise<HeldFile | null> {
		const [row] = await this.sql`
			SELECT id, size FROM session_files WHERE hash = ${hash} AND id IN (
				SELECT file_id FROM session_file_uses WHERE session_id = ${sessionId})`;
		return row === undefined ? null : { id: String(row.id), size: Number(row.size) };
	}

	/**
	 * Creates the work session `id` or replaces it, within the user's storage and work session
	 * limits. While the user's row is locked `state` gives the state's bytes, told when the
	 * session was last saved, or null for a new one, and `write` stores them. `files` are the state's files, or undefined to
	 * leave them as they are. Null when another user's session has the id. Throws ToolChangedError
	 * when the session was made in another tool.
	 */
	async save(
		userId: string,
		session: { id: string; tool: string; title: string; files: SessionFile[] | undefined },
		state: (modifiedAt: number | null) => Promise<Uint8Array<ArrayBuffer>>,
		write: (state: Uint8Array<ArrayBuffer>) => Promise<void>,
	): Promise<SavedWorkSession | null> {
		if (!UUID.test(session.id)) return null;
		try {
			return await this.locked(userId, async (tx, stored) => {
				const [existing] = await tx`
					SELECT user_id, tool, size, modified_at FROM work_sessions WHERE id = ${session.id}`;
				if (existing === undefined) await this.checkCount(tx, userId);
				else if (String(existing.user_id) !== userId) return null;
				else if (existing.tool !== session.tool)
					throw new ToolChangedError("The session belongs to another tool");
				const bytes = await state((existing?.modified_at as Date | undefined)?.getTime() ?? null);
				const more = bytes.byteLength - Number(existing?.size ?? 0);
				if (stored + more > STORAGE_LIMIT) throw new QuotaError("storage");
				await tx`
					INSERT INTO work_sessions (id, user_id, tool, title, size)
					VALUES (${session.id}, ${userId}, ${session.tool}, ${session.title}, ${bytes.byteLength})
					ON CONFLICT (id) DO UPDATE SET title = excluded.title, size = excluded.size,
						modified_at = now()`;
				await use(tx, userId, more);
				const missing = await this.useFiles(tx, userId, session.id, session.files);
				const unused = session.files === undefined ? [] : await dropUnused(tx, userId);
				const [row] = await this.read(tx, userId, session.id);
				await write(bytes);
				return {
					session: toWorkSession(row as Row),
					created: existing === undefined,
					missing,
					unused,
				};
			});
		} catch (error) {
			// Another user created a session with this id at the same moment.
			if (isUniqueViolation(error)) return null;
			throw error;
		}
	}

	private async checkCount(tx: TransactionSql, userId: string): Promise<void> {
		const [held] = await tx`
			SELECT count(*) AS held FROM work_sessions WHERE user_id = ${userId}`;
		if (Number(held?.held ?? 0) >= WORK_SESSION_LIMIT) throw new QuotaError("work-sessions");
	}

	/** Records which files the session has, and answers the hashes of those the account lacks. */
	private async useFiles(
		tx: TransactionSql,
		userId: string,
		sessionId: string,
		files: SessionFile[] | undefined,
	): Promise<string[]> {
		if (files === undefined) return [];
		await tx`DELETE FROM session_file_uses WHERE session_id = ${sessionId}`;
		if (files.length === 0) return [];
		const hashes = [...new Set(files.map((file) => file.hash))];
		const rows = await tx`
			SELECT id, hash FROM session_files WHERE user_id = ${userId} AND hash IN ${tx(hashes)}`;
		const held = new Map(rows.map((row) => [String(row.hash), String(row.id)]));
		const uses = files.flatMap(({ path, hash }) => {
			const file = held.get(hash);
			return file === undefined ? [] : [{ session_id: sessionId, path, file_id: file }];
		});
		if (uses.length > 0)
			await tx`INSERT INTO session_file_uses ${tx(uses)} ON CONFLICT (session_id, path) DO NOTHING`;
		return hashes.filter((hash) => !held.has(hash));
	}

	/**
	 * Records a file whose contents were stored under `file.id`, and that the session has it at
	 * `paths`. Answers the id the account has it under: another one when it had the file already. Null
	 * when the user has no such session.
	 */
	async addFile(
		userId: string,
		sessionId: string,
		file: { id: string; hash: string; size: number },
		paths: string[],
	): Promise<string | null> {
		if (!UUID.test(sessionId)) return null;
		return this.locked(userId, async (tx, stored) => {
			const [session] = await tx`
				SELECT 1 FROM work_sessions WHERE id = ${sessionId} AND user_id = ${userId}`;
			if (session === undefined) return null;
			const [known] = await tx`
				SELECT id FROM session_files WHERE user_id = ${userId} AND hash = ${file.hash}`;
			if (known === undefined) {
				if (stored + file.size > STORAGE_LIMIT) throw new QuotaError("storage");
				await tx`
					INSERT INTO session_files (id, user_id, hash, size)
					VALUES (${file.id}, ${userId}, ${file.hash}, ${file.size})`;
				await use(tx, userId, file.size);
			}
			const id = String(known?.id ?? file.id);
			for (const path of paths)
				await tx`
					INSERT INTO session_file_uses (session_id, path, file_id)
					VALUES (${sessionId}, ${path}, ${id})
					ON CONFLICT (session_id, path) DO UPDATE SET file_id = excluded.file_id`;
			return id;
		});
	}

	/**
	 * Deletes a work session and gives its storage back. `remove` deletes the state before the record
	 * is gone for good, so when it fails the session stays. Answers the ids of the files nothing uses
	 * any more, or null when the user has no such session.
	 */
	async delete(userId: string, id: string, remove: () => Promise<void>): Promise<string[] | null> {
		if (!UUID.test(id)) return null;
		return this.locked(userId, async (tx) => {
			const [row] = await tx`
				DELETE FROM work_sessions WHERE id = ${id} AND user_id = ${userId} RETURNING size`;
			if (row === undefined) return null;
			await use(tx, userId, -Number(row.size));
			const unused = await dropUnused(tx, userId);
			await remove();
			return unused;
		});
	}
}
