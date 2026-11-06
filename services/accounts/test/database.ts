import postgres, { type Sql } from "postgres";
import { afterAll, inject } from "vitest";
import { migrate } from "../src/local/migrate.ts";

/** A new, empty database for one test file, dropped when the file finishes. Returns its URL. */
export async function emptyDatabase(): Promise<string> {
	const admin = postgres(inject("postgresUrl"), { max: 1, onnotice: () => {} });
	const name = `test_${crypto.randomUUID().replaceAll("-", "")}`;
	await admin.unsafe(`CREATE DATABASE ${name}`);
	afterAll(async () => {
		await admin.unsafe(`DROP DATABASE ${name} WITH (FORCE)`);
		await admin.end();
	});
	const url = new URL(inject("postgresUrl"));
	url.pathname = `/${name}`;
	return url.toString();
}

/** A new, migrated database for one test file, dropped when the file finishes. */
export async function freshDatabase(): Promise<Sql> {
	const sql = postgres(await emptyDatabase(), { onnotice: () => {} });
	await migrate(sql);
	afterAll(() => sql.end());
	return sql;
}
