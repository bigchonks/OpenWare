import { beforeAll, describe, expect, it } from "vitest";
import { sha256Hex } from "../src/crypto.ts";
import {
	AccountStore,
	FILE_LIMIT,
	type NewPasskey,
	PasskeyTakenError,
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

function passkey(id: string): NewPasskey {
	return { id, publicKey: new Uint8Array([1, 2, 3]), counter: 0, transports: ["internal"] };
}

async function newUser(name = "Ada") {
	const account = {
		id: crypto.randomUUID(),
		displayName: name,
		passkey: passkey(crypto.randomUUID()),
		codeHashes: [],
	};
	return (await store.createAccount(account)).user;
}

const kept = async () => {};

async function sessionCount(userId: string): Promise<number> {
	const [row] = await sql`SELECT count(*) AS sessions FROM sessions WHERE user_id = ${userId}`;
	return Number(row?.sessions);
}

describe("challenges", () => {
	it("work once, only for their kind, and not after they expire", async () => {
		const id = await store.createChallenge("login", "abc");
		expect(await store.takeChallenge(id, "register")).toBeNull();
		expect((await store.takeChallenge(id, "login"))?.challenge).toBe("abc");
		expect(await store.takeChallenge(id, "login")).toBeNull();

		const old = await store.createChallenge("login", "late");
		await sql`UPDATE challenges SET expires_at = now() - interval '1 second' WHERE id = ${old}`;
		expect(await store.takeChallenge(old, "login")).toBeNull();
		expect(await store.takeChallenge("not-a-uuid", "login")).toBeNull();
		expect(await store.takeChallenge("-".repeat(36), "login")).toBeNull();
	});

	it("are removed once expired, when the next one is made", async () => {
		const old = await store.createChallenge("login", "stale");
		await sql`UPDATE challenges SET expires_at = now() - interval '1 second' WHERE id = ${old}`;
		const next = await store.createChallenge("login", "fresh");
		const left = await sql`SELECT id FROM challenges WHERE id IN ${sql([old, next])}`;
		expect(left.map((row) => row.id)).toEqual([next]);
	});
});

describe("users and passkeys", () => {
	it("creates a user with a passkey and keeps the last passkey", async () => {
		const user = await newUser();
		expect(user).toMatchObject({ displayName: "Ada", plan: "free", storageUsed: 0 });
		const [first] = await store.passkeys(user.id);
		expect(first?.publicKey).toEqual(new Uint8Array([1, 2, 3]));

		expect(await store.deletePasskey(user.id, first?.id ?? "")).toBe(false);
		await store.addPasskey(user.id, passkey("second"));
		await store.usePasskey("second", 7);
		expect((await store.passkey("second"))?.counter).toBe(7);
		expect(await store.deletePasskey(user.id, "second")).toBe(true);
		expect(await store.passkeys(user.id)).toHaveLength(1);
	});

	it("keeps one passkey when two removals run at once", async () => {
		const removeBoth = async () => {
			const user = await newUser();
			await store.addPasskey(user.id, passkey(crypto.randomUUID()));
			const ids = (await store.passkeys(user.id)).map((key) => key.id);
			await Promise.all(ids.map((id) => store.deletePasskey(user.id, id)));
			return (await store.passkeys(user.id)).length;
		};
		const left = await Promise.all(Array.from({ length: 5 }, removeBoth));
		expect(left).toEqual([1, 1, 1, 1, 1]);
	});

	it("refuses a passkey another user already registered", async () => {
		const user = await newUser();
		const [taken] = await store.passkeys(user.id);
		await expect(
			store.addPasskey((await newUser()).id, passkey(taken?.id ?? "")),
		).rejects.toBeInstanceOf(PasskeyTakenError);
	});

	it("creates an account whole, or not at all when its passkey is taken", async () => {
		const id = crypto.randomUUID();
		const held = passkey(`first-${id}`);
		const created = await store.createAccount({
			id,
			displayName: "Ada",
			passkey: held,
			codeHashes: ["c1", "c2"],
		});
		expect(created.user).toMatchObject({ id, displayName: "Ada" });
		expect((await store.sessionUser(created.token))?.id).toBe(id);
		expect(await store.recoveryCodesLeft(id)).toBe(2);

		const other = crypto.randomUUID();
		await expect(
			store.createAccount({ id: other, displayName: "Eve", passkey: held, codeHashes: ["c3"] }),
		).rejects.toBeInstanceOf(PasskeyTakenError);
		expect(await store.user(other)).toBeNull();
		expect(await sql`SELECT 1 FROM recovery_codes WHERE code_hash = 'c3'`).toHaveLength(0);
	});

	it("ends the user's other sessions when a passkey is removed", async () => {
		const user = await newUser();
		const other = await newUser("Grace");
		const mine = await store.createSession(user.id);
		const elsewhere = await store.createSession(user.id);
		const theirs = await store.createSession(other.id);
		await store.addPasskey(user.id, passkey(`spare-${user.id}`));

		expect(await store.deletePasskey(user.id, "no-such-passkey", mine)).toBe(false);
		expect((await store.sessionUser(elsewhere))?.id).toBe(user.id);

		expect(await store.deletePasskey(user.id, `spare-${user.id}`, mine)).toBe(true);
		expect((await store.sessionUser(mine))?.id).toBe(user.id);
		expect(await store.sessionUser(elsewhere)).toBeNull();
		expect(await sessionCount(user.id)).toBe(1);
		expect((await store.sessionUser(theirs))?.id).toBe(other.id);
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

describe("recovery codes", () => {
	it("each sign in once, and new codes replace old ones", async () => {
		const user = await newUser();
		await store.replaceRecoveryCodes(user.id, ["a1", "a2"]);
		expect((await store.recoverSession("a1"))?.user.id).toBe(user.id);
		expect(await store.recoverSession("a1")).toBeNull();
		expect(await store.recoveryCodesLeft(user.id)).toBe(1);
		await store.replaceRecoveryCodes(user.id, ["b1"]);
		expect(await store.recoverSession("a2")).toBeNull();
		expect(await store.recoveryCodesLeft(user.id)).toBe(1);
		await store.replaceRecoveryCodes(user.id, []);
		expect(await store.recoveryCodesLeft(user.id)).toBe(0);
	});

	it("start the only session of the user when one signs in", async () => {
		const user = await newUser();
		const other = await newUser("Grace");
		const stolen = await store.createSession(user.id);
		const theirs = await store.createSession(other.id);
		await store.replaceRecoveryCodes(user.id, ["r1"]);

		const recovered = present(await store.recoverSession("r1"));
		expect(await store.sessionUser(stolen)).toBeNull();
		expect((await store.sessionUser(recovered.token))?.id).toBe(user.id);
		expect(await sessionCount(user.id)).toBe(1);
		expect((await store.sessionUser(theirs))?.id).toBe(other.id);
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
