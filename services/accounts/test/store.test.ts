import { beforeAll, describe, expect, it } from "vitest";
import { sha256Hex } from "../src/crypto.ts";
import { AccountStore, type NewPasskey, QuotaError, STORAGE_LIMIT } from "../src/store.ts";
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
	return store.createUser(crypto.randomUUID(), name, passkey(crypto.randomUUID()));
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
		).rejects.toThrow();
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
	});
});

describe("recovery codes", () => {
	it("each sign in once, and new codes replace old ones", async () => {
		const user = await newUser();
		await store.replaceRecoveryCodes(user.id, ["a1", "a2"]);
		expect(await store.useRecoveryCode("a1")).toBe(user.id);
		expect(await store.useRecoveryCode("a1")).toBeNull();
		expect(await store.recoveryCodesLeft(user.id)).toBe(1);
		await store.replaceRecoveryCodes(user.id, ["b1"]);
		expect(await store.useRecoveryCode("a2")).toBeNull();
		expect(await store.recoveryCodesLeft(user.id)).toBe(1);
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

		expect(await store.deleteFile(user.id, saved.id)).toBe(true);
		expect(await store.deleteFile(user.id, saved.id)).toBe(false);
		expect((await store.user(user.id))?.storageUsed).toBe(0);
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
		expect(await store.deleteFile(other.id, mine.id)).toBe(false);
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
});
