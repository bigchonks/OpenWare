import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Sql } from "postgres";

export const MIGRATIONS = join(import.meta.dirname, "../../migrations");

/** Applies every migration not yet recorded, each in its own transaction. Returns their names. */
export async function migrate(sql: Sql, directory = MIGRATIONS): Promise<string[]> {
	await sql`CREATE TABLE IF NOT EXISTS schema_migrations (
		name text PRIMARY KEY,
		applied_at timestamptz NOT NULL DEFAULT now()
	)`;
	const applied = new Set((await sql`SELECT name FROM schema_migrations`).map((row) => row.name));
	const pending = (await readdir(directory))
		.filter((name) => name.endsWith(".sql") && !applied.has(name))
		.sort();
	for (const name of pending) {
		const statements = await readFile(join(directory, name), "utf8");
		await sql.begin(async (tx) => {
			await tx.unsafe(statements);
			await tx`INSERT INTO schema_migrations (name) VALUES (${name})`;
		});
	}
	return pending;
}
