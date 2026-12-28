import { beforeAll, describe, expect, it } from "vitest";
import { sha256Hex } from "../src/crypto.ts";
import {
	AccountStore,
	EMAIL_CODES_PER_HOUR,
	FILE_LIMIT,
	QuotaError,
	STORAGE_LIMIT,
} from "../src/store.ts";
import { freshDatabase } from "./database.ts";

let store: AccountStore;
let sql: Awaited<ReturnType<typeof freshDatabase>>;

beforeAll(async () => {
	sql = await freshDatabase();
	store = new AccountStore(sql);
});

function present<T>(value: T | null | undefined): T {
	if (value === null || value === undefined) throw new Error("expected a value");
	return value;
}

async function newUser(name = "Ada") {
	const email = `${crypto.randomUUID()}@example.com`;
	return (await store.createEmailAccount({ displayName: name, email, passwordHash: "hash" })).user;
}

const kept = async () => {};

describe("credits", () => {
	it("are counted for each account, month and feature", async () => {
		const limit = 10_000;
		const [ada, grace] = [await newUser(), await newUser("Grace")];
		expect(await store.creditsUsed(ada.id, "2026-12-01")).toBe(0);
		await Promise.all([
			store.holdCredits(ada.id, "2026-12-01", "assistant", { most: 1200, limit }),
			store.holdCredits(ada.id, "2026-12-01", "assistant", { most: 300, limit }),
			store.holdCredits(ada.id, "2026-12-01", "other", { most: 1000, limit }),
			store.holdCredits(ada.id, "2026-11-01", "assistant", { most: 9, limit }),
			store.holdCredits(grace.id, "2026-12-01", "assistant", { most: 5, limit }),
		]);
		expect(await store.creditsUsed(ada.id, "2026-12-01")).toBe(2500);
		const [row] = await sql`
			SELECT requests FROM credit_use
			WHERE user_id = ${ada.id} AND period = '2026-12-01' AND feature = 'assistant'`;
		expect(row?.requests).toBe(2);
	});

	it("cannot be held twice by requests sent together", async () => {
		const { id } = await newUser();
		const month = "2026-12-01";
		const holds = await Promise.all(
			Array.from({ length: 30 }, (_, n) =>
				store.holdCredits(id, month, n % 2 ? "assistant" : "other", { most: 300, limit: 1000 }),
			),
		);
		const got = holds.filter((found) => found !== null).map(({ held }) => held);
		expect(got.toSorted((a, b) => b - a)).toEqual([300, 300, 300, 100]);
		expect(await store.creditsUsed(id, month)).toBe(1000);
	});

	it("settle to what was used, and give the rest back", async () => {
		const { id } = await newUser();
		const month = "2026-12-01";
		const most = { most: 800, limit: 1000 };
		expect(await store.holdCredits(id, month, "assistant", most)).toEqual({ before: 0, held: 800 });
		await store.settleCredits(id, month, "assistant", { held: 800, used: 50 });
		expect(await store.holdCredits(id, month, "assistant", most)).toEqual({
			before: 50,
			held: 800,
		});
		await store.settleCredits(id, month, "assistant", { held: 800, used: 1100 });
		expect(await store.creditsUsed(id, month)).toBe(1150);
		expect(await store.holdCredits(id, month, "assistant", most)).toBeNull();
	});
});

describe("emailed codes", () => {
	it("stay within the hour's number, with one that works, when asked for together", async () => {
		const email = `${crypto.randomUUID()}@example.com`;
		const ids = await Promise.all(
			Array.from({ length: 20 }, () => store.createEmailCode("reset", email, { codeHash: "x" })),
		);
		expect(ids.filter((id) => id !== null)).toHaveLength(EMAIL_CODES_PER_HOUR);
		const working = await sql`
			SELECT id FROM email_codes WHERE email = ${email} AND code_hash IS NOT NULL`;
		expect(working).toHaveLength(1);
	});
});

describe("sessions", () => {
	it("finds the user by token until the session ends or expires", async () => {
		const user = await newUser();
		const token = await store.createSession(user.id);
		expect((await store.sessionUser(token))?.id).toBe(user.id);
		expect(await store.sessionUser("unknown")).toBeNull();
		await store.deleteSession(token);
		expect(await store.sessionUser(token)).toBeNull();

		const expiring = await store.createSession(user.id);
		await sql`UPDATE sessions SET expires_at = now() - interval '1 second'
			WHERE token_hash = ${await sha256Hex(expiring)}`;
		expect(await store.sessionUser(expiring)).toBeNull();

		const replaced = await store.createSession(user.id);
		const next = await store.createSession(user.id, replaced);
		const rows = await sql`SELECT token_hash FROM sessions WHERE user_id = ${user.id}`;
		const left = rows.map((row) => row.token_hash);
		expect(left).toContain(await sha256Hex(next));
		expect(left).not.toContain(await sha256Hex(replaced));
		expect(left).not.toContain(await sha256Hex(expiring));
	});

	it("renew once a day of their length has passed, and never after they expire", async () => {
		const user = await newUser();
		const token = await store.createSession(user.id);
		const hash = await sha256Hex(token);
		expect(await store.renewSession(token)).toBe(false);

		await sql`UPDATE sessions SET expires_at = now() + interval '28 days' WHERE token_hash = ${hash}`;
		expect(await store.renewSession(token)).toBe(true);
		expect(await store.renewSession(token)).toBe(false);

		await sql`UPDATE sessions SET expires_at = now() - interval '1 second' WHERE token_hash = ${hash}`;
		expect(await store.renewSession(token)).toBe(false);
		expect(await store.sessionUser(token)).toBeNull();
	});

	it("start without waiting for a session row another statement holds", async () => {
		const user = await newUser();
		const expired = await store.createSession(user.id);
		const replaced = await store.createSession(user.id);
		const held = [await sha256Hex(expired), await sha256Hex(replaced)];
		await sql`UPDATE sessions SET expires_at = now() - interval '1 second'
			WHERE token_hash = ${held[0] ?? ""}`;

		let timer: ReturnType<typeof setTimeout> | undefined;
		const outcome = await sql.begin(async (tx) => {
			await tx`SELECT 1 FROM sessions WHERE token_hash IN ${tx(held)} FOR UPDATE`;
			const started = store.createSession(user.id, replaced);
			const waiting = new Promise<null>((resolve) => {
				timer = setTimeout(resolve, 2000, null);
			});
			return { started, token: await Promise.race([started, waiting]) };
		});
		clearTimeout(timer);
		const token = await outcome.started;
		expect(outcome.token).toBe(token);
		expect((await store.sessionUser(token))?.id).toBe(user.id);

		await store.createSession(user.id, replaced);
		const left = await sql`SELECT 1 FROM sessions WHERE token_hash IN ${sql(held)}`;
		expect(left).toHaveLength(0);
	});

	it("can start while the user's file is being stored", async () => {
		const user = await newUser();
		let token = "";
		await store.saveFile(user.id, { name: "a", type: "text/plain", size: 1 }, async () => {
			token = await store.createSession(user.id);
		});
		expect((await store.sessionUser(token))?.id).toBe(user.id);
	});
});

describe("files", () => {
	it("tracks storage across saves, replacements and deletes", async () => {
		const user = await newUser();
		const written: string[] = [];
		const write = async (id: string) => {
			written.push(id);
		};
		const saved = present(
			await store.saveFile(user.id, { name: "a.pdf", type: "application/pdf", size: 100 }, write),
		);
		expect(saved).toMatchObject({ name: "a.pdf", size: 100 });
		expect(written).toEqual([saved.id]);
		expect((await store.user(user.id))?.storageUsed).toBe(100);

		await store.saveFile(
			user.id,
			{ id: saved.id, name: "b.pdf", type: "application/pdf", size: 40 },
			write,
		);
		expect((await store.user(user.id))?.storageUsed).toBe(40);
		expect((await store.files(user.id)).map((f) => f.name)).toEqual(["b.pdf"]);

		const removed: string[] = [];
		const remove = async (id: string) => {
			removed.push(id);
		};
		expect(await store.deleteFile(user.id, saved.id, remove)).toBe(true);
		expect(await store.deleteFile(user.id, saved.id, remove)).toBe(false);
		expect(removed).toEqual([saved.id]);
		expect((await store.user(user.id))?.storageUsed).toBe(0);
	});

	it("gives a new file the id its contents were stored under", async () => {
		const user = await newUser();
		const newId = crypto.randomUUID();
		const saved = await store.saveFile(
			user.id,
			{ newId, name: "a", type: "text/plain", size: 1 },
			kept,
		);
		expect(saved?.id).toBe(newId);
	});

	it("answers no file for an id that is not one", async () => {
		const user = await newUser();
		for (const id of ["abc", "-".repeat(36)]) {
			const file = { id, name: "a", type: "text/plain", size: 1 };
			expect(await store.saveFile(user.id, file, kept)).toBeNull();
			expect(await store.file(user.id, id)).toBeNull();
			expect(await store.deleteFile(user.id, id, kept)).toBe(false);
		}
	});

	it("refuses a new file past the file limit, but still replaces one", async () => {
		const user = await newUser();
		await sql`
			INSERT INTO files (user_id, name, type, size)
			SELECT ${user.id}, 'empty', 'text/plain', 0 FROM generate_series(1, ${FILE_LIMIT})`;
		const refused = store.saveFile(user.id, { name: "more", type: "text/plain", size: 0 }, kept);
		await expect(refused).rejects.toMatchObject({ limit: "files" });

		const [held] = await store.files(user.id);
		const replaced = await store.saveFile(
			user.id,
			{ id: present(held).id, name: "kept", type: "text/plain", size: 3 },
			kept,
		);
		expect(replaced?.name).toBe("kept");
	});

	it("refuses a save past the limit without writing, and keeps files private", async () => {
		const user = await newUser();
		let wrote = false;
		const file = { name: "big.bin", type: "application/octet-stream", size: STORAGE_LIMIT + 1 };
		await expect(
			store.saveFile(user.id, file, async () => {
				wrote = true;
			}),
		).rejects.toBeInstanceOf(QuotaError);
		expect(wrote).toBe(false);

		const mine = present(
			await store.saveFile(user.id, { name: "a", type: "text/plain", size: 1 }, async () => {}),
		);
		const other = await newUser("Grace");
		expect(await store.file(other.id, mine.id)).toBeNull();
		expect(
			await store.saveFile(
				other.id,
				{ id: mine.id, name: "x", type: "text/plain", size: 1 },
				async () => {},
			),
		).toBeNull();
		expect(await store.deleteFile(other.id, mine.id, kept)).toBe(false);
	});

	it("cannot pass the limit with concurrent saves", async () => {
		const user = await newUser();
		const half = { name: "half", type: "application/octet-stream", size: STORAGE_LIMIT / 2 + 1 };
		const slow = () => new Promise<void>((resolve) => setTimeout(resolve, 50));
		const results = await Promise.allSettled([
			store.saveFile(user.id, half, slow),
			store.saveFile(user.id, half, slow),
		]);
		expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
		expect((await store.user(user.id))?.storageUsed).toBe(half.size);
	});

	it("rolls back the record when storing the contents fails", async () => {
		const user = await newUser();
		const failing = async () => {
			throw new Error("R2 unavailable");
		};
		await expect(
			store.saveFile(user.id, { name: "a", type: "text/plain", size: 5 }, failing),
		).rejects.toThrow("R2 unavailable");
		expect(await store.files(user.id)).toEqual([]);
		expect((await store.user(user.id))?.storageUsed).toBe(0);
	});

	it("keeps the record when deleting the contents fails", async () => {
		const user = await newUser();
		const saved = present(
			await store.saveFile(user.id, { name: "a", type: "text/plain", size: 5 }, kept),
		);
		const failing = async () => {
			throw new Error("R2 unavailable");
		};
		await expect(store.deleteFile(user.id, saved.id, failing)).rejects.toThrow("R2 unavailable");
		expect(await store.file(user.id, saved.id)).toMatchObject({ size: 5 });
		expect((await store.user(user.id))?.storageUsed).toBe(5);
	});

	it("replaces and deletes one file at once without a deadlock", async () => {
		const user = await newUser();
		for (let round = 0; round < 5; round++) {
			const saved = present(
				await store.saveFile(user.id, { name: "a", type: "text/plain", size: 5 }, kept),
			);
			const [replaced, deleted] = await Promise.all([
				store.saveFile(user.id, { id: saved.id, name: "b", type: "text/plain", size: 7 }, kept),
				store.deleteFile(user.id, saved.id, kept),
			]);
			expect(replaced === null || replaced.name === "b").toBe(true);
			expect(deleted).toBe(true);
		}
		expect(await store.files(user.id)).toEqual([]);
		expect((await store.user(user.id))?.storageUsed).toBe(0);
	});
});
