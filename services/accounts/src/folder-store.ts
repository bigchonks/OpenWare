import type { Sql, TransactionSql } from "postgres";
import { isUniqueViolation, UUID } from "./database.ts";

/** Folders one account can have. */
export const FOLDER_LIMIT = 1_000;
/** How deep folders can be inside each other. */
export const FOLDER_DEPTH = 10;

export interface FolderRecord {
	id: string;
	name: string;
	/** The folder it is in, or null at the top. */
	parent: string | null;
}

/** Why a folder could not be made, renamed or moved. */
export type FolderProblem = "taken" | "missing" | "inside-itself" | "too-deep" | "too-many";

export class FolderError extends Error {
	readonly problem: FolderProblem;

	constructor(problem: FolderProblem) {
		super(`The folder is ${problem}`);
		this.problem = problem;
	}
}

type Row = Record<string, unknown>;

const toFolder = (row: Row): FolderRecord => ({
	id: String(row.id),
	name: String(row.name),
	parent: row.parent === null ? null : String(row.parent),
});

/**
 * Runs `work` with the user's row locked, so the account's changes wait for each other, and tells it
 * the storage in use.
 */
export type Locked = <T>(
	userId: string,
	work: (tx: TransactionSql, used: number) => Promise<T>,
) => Promise<T>;

/** Throws when `id` is neither null, for the top, nor one of the user's folders. */
export async function checkFolder(
	tx: TransactionSql,
	userId: string,
	id: string | null,
): Promise<void> {
	if (id === null) return;
	const [row] = UUID.test(id)
		? await tx`SELECT 1 FROM folders WHERE id = ${id} AND user_id = ${userId}`
		: [];
	if (row === undefined) throw new FolderError("missing");
}

export class FolderStore {
	private readonly sql: Sql;
	private readonly locked: Locked;

	constructor(sql: Sql, locked: Locked) {
		this.sql = sql;
		this.locked = locked;
	}

	async all(userId: string): Promise<FolderRecord[]> {
		const rows = await this.sql`
			SELECT id, name, parent FROM folders WHERE user_id = ${userId} ORDER BY lower(name)`;
		return rows.map(toFolder);
	}

	async create(userId: string, name: string, parent: string | null): Promise<FolderRecord> {
		return this.locked(userId, async (tx) => {
			await checkFolder(tx, userId, parent);
			const [held] = await tx`SELECT count(*) AS held FROM folders WHERE user_id = ${userId}`;
			if (Number(held?.held ?? 0) >= FOLDER_LIMIT) throw new FolderError("too-many");
			if ((await above(tx, parent)).length >= FOLDER_DEPTH) throw new FolderError("too-deep");
			const [row] = await tx`
				INSERT INTO folders (user_id, name, parent) VALUES (${userId}, ${name}, ${parent})
				RETURNING *`;
			return toFolder(row as Row);
		}).catch(sameName);
	}

	/** Renames a folder, moves it, or both. What is left out stays as it is. */
	async change(
		userId: string,
		id: string,
		{ name, parent }: { name?: string; parent?: string | null },
	): Promise<FolderRecord> {
		return this.locked(userId, async (tx) => {
			await checkFolder(tx, userId, id);
			if (parent !== undefined) {
				await checkFolder(tx, userId, parent);
				const over = await above(tx, parent);
				if (over.includes(id)) throw new FolderError("inside-itself");
				if (over.length + (await height(tx, id)) > FOLDER_DEPTH) throw new FolderError("too-deep");
			}
			const [row] = await tx`
				UPDATE folders SET name = coalesce(${name ?? null}, name),
					parent = ${parent === undefined ? tx`parent` : parent}
				WHERE id = ${id} RETURNING *`;
			return toFolder(row as Row);
		}).catch(sameName);
	}

	/**
	 * Deletes a folder with everything in it and gives the storage back. `remove` deletes the
	 * contents of the files first, so when it fails nothing is gone from the list.
	 */
	async delete(
		userId: string,
		id: string,
		remove: (files: string[]) => Promise<void>,
	): Promise<void> {
		await this.locked(userId, async (tx) => {
			await checkFolder(tx, userId, id);
			const files = await tx`
				WITH RECURSIVE inside AS (
					SELECT id FROM folders WHERE id = ${id}
					UNION SELECT folders.id FROM folders JOIN inside ON folders.parent = inside.id
				)
				DELETE FROM files WHERE folder IN (SELECT id FROM inside) RETURNING id, size`;
			const size = files.reduce((sum, file) => sum + Number(file.size), 0);
			await tx`UPDATE users SET storage_used = storage_used - ${size} WHERE id = ${userId}`;
			await tx`DELETE FROM folders WHERE id = ${id}`;
			await remove(files.map((file) => String(file.id)));
		});
	}
}

function sameName(error: unknown): never {
	throw isUniqueViolation(error) ? new FolderError("taken") : error;
}

/** The folder and those it is in, up to the top. */
async function above(tx: TransactionSql, id: string | null): Promise<string[]> {
	const rows = await tx`
		WITH RECURSIVE over AS (
			SELECT id, parent FROM folders WHERE id = ${id}
			UNION SELECT folders.id, folders.parent FROM folders JOIN over ON folders.id = over.parent
		)
		SELECT id FROM over`;
	return rows.map((row) => String(row.id));
}

/** How many folders deep the folder is, itself included. */
async function height(tx: TransactionSql, id: string): Promise<number> {
	const [row] = await tx`
		WITH RECURSIVE inside AS (
			SELECT id, 1 AS depth FROM folders WHERE id = ${id}
			UNION SELECT folders.id, inside.depth + 1 FROM folders JOIN inside ON folders.parent = inside.id
		)
		SELECT max(depth) AS depth FROM inside`;
	return Number(row?.depth ?? 0);
}
