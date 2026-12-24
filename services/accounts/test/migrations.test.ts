import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import postgres from "postgres";
import { afterAll, expect, it } from "vitest";
import { emptyDatabase } from "./database.ts";

const FOLDER = join(import.meta.dirname, "../migrations");
const sql = postgres(await emptyDatabase(), { onnotice: () => {} });
afterAll(() => sql.end());

it("leaving passkeys behind keeps every account with an address or Google, and no other", async () => {
	const names = readdirSync(FOLDER).sort();
	const at = names.findIndex((name) => name.startsWith("0007"));
	const run = (name: string) => sql.unsafe(readFileSync(join(FOLDER, name), "utf8"));
	for (const name of names.slice(0, at)) await run(name);
	const add = async (name: string, email: string | null) => {
		const [row] = await sql`
			INSERT INTO users (display_name, email) VALUES (${name}, ${email}) RETURNING id`;
		await sql`INSERT INTO passkeys (id, user_id, public_key) VALUES (${name}, ${row?.id}, '')`;
		return String(row?.id);
	};
	const google = (id: string, email: string) => sql`
		INSERT INTO identities (provider, subject, user_id, email)
		VALUES ('google', ${id}, ${id}, ${email})`;
	await add("With address", "a@example.com");
	await google(await add("With Google", null), "b@example.com");
	const lost = await add("Passkey only", null);
	await sql`INSERT INTO files (user_id, name, type, size) VALUES (${lost}, 'a', 'text/plain', 1)`;

	await run(names[at] ?? "");
	const left = await sql`SELECT display_name, email FROM users ORDER BY email`;
	expect(left.map((row) => [row.display_name, row.email])).toEqual([
		["With address", "a@example.com"],
		["With Google", "b@example.com"],
	]);
	expect(await sql`SELECT 1 FROM files`).toHaveLength(0);
});
