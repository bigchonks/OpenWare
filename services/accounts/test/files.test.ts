import { COMMIT_A, toolEntry } from "@openware/platform/testing";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { handleAccounts } from "../src/handler.ts";
import { FILE_LIMIT, STORAGE_LIMIT } from "../src/store.ts";
import { Browser, ORIGIN, type TestApi, testApi } from "./api.ts";

let api: TestApi;
let ada: Browser;

beforeAll(async () => {
	api = await testApi();
	ada = new Browser(api);
	await ada.signUp("Ada");
});

const bytes = (text: string) => new TextEncoder().encode(text);

async function save(browser: Browser, name: string, content: string, type = "application/pdf") {
	return browser.request("POST", "/api/files", bytes(content), {
		"X-File-Name": encodeURIComponent(name),
		"Content-Type": type,
	});
}

describe("cloud files", () => {
	it("saves, lists, opens, replaces and deletes a file, tracking storage", async () => {
		const saved = await save(ada, "Report é.pdf", "%PDF-1");
		expect(saved.status).toBe(201);
		const file = await saved.json();
		expect(file).toMatchObject({ name: "Report é.pdf", type: "application/pdf", size: 6 });
		await save(ada, "notes.txt", "hello", "text/plain");

		const pdfs = await (await ada.request("GET", "/api/files?accept=.pdf")).json();
		expect(pdfs.map((f: { name: string }) => f.name)).toEqual(["Report é.pdf"]);

		const opened = await ada.request("GET", `/api/files/${file.id}`);
		expect(await opened.text()).toBe("%PDF-1");
		expect(opened.headers.get("Content-Type")).toBe("application/octet-stream");
		expect(opened.headers.get("Content-Disposition")).toBe("attachment");
		expect(opened.headers.get("X-File-Type")).toBe("application/pdf");
		expect(decodeURIComponent(opened.headers.get("X-File-Name") ?? "")).toBe("Report é.pdf");

		const replaced = await ada.request("PUT", `/api/files/${file.id}`, bytes("%PDF-12"), {
			"X-File-Name": "Report.pdf",
			"Content-Type": "application/pdf",
		});
		expect(await replaced.json()).toMatchObject({ id: file.id, size: 7 });
		expect((await (await ada.request("GET", "/api/me")).json()).storage.used).toBe(12);

		expect((await ada.request("DELETE", `/api/files/${file.id}`)).status).toBe(204);
		expect((await ada.request("GET", `/api/files/${file.id}`)).status).toBe(404);
		expect(api.files.objects.size).toBe(1);
	});

	it("lists by extension, type and type family, ignoring case", async () => {
		const eve = new Browser(api);
		await eve.signUp("Eve");
		await save(eve, "Scan.PNG", "png", "image/png");
		await save(eve, "photo.jpg", "jpg", "image/jpeg");
		await save(eve, "notes.txt", "hello", "text/plain");
		const names = async (accept: string) => {
			const query = `?accept=${encodeURIComponent(accept)}`;
			const files = await (await eve.request("GET", `/api/files${query}`)).json();
			return files.map((file: { name: string }) => file.name).sort();
		};

		expect(await names("image/*")).toEqual(["Scan.PNG", "photo.jpg"]);
		expect(await names("IMAGE/PNG")).toEqual(["Scan.PNG"]);
		expect(await names(".png, text/*")).toEqual(["Scan.PNG", "notes.txt"]);
		expect(await names("audio/*")).toEqual([]);
		expect(await names("image")).toEqual([]);
	});

	it("keeps each user's files private", async () => {
		const file = await (await save(ada, "private.pdf", "secret")).json();
		const grace = new Browser(api);
		await grace.signUp("Grace");
		expect(await (await grace.request("GET", "/api/files")).json()).toEqual([]);
		expect((await grace.request("GET", `/api/files/${file.id}`)).status).toBe(404);
		expect((await grace.request("DELETE", `/api/files/${file.id}`)).status).toBe(404);
	});

	it("refuses files without a name, with a bad type, or over the size limit", async () => {
		const unnamed = await ada.request("POST", "/api/files", bytes("x"), {
			"Content-Type": "text/plain",
		});
		expect(unnamed.status).toBe(400);
		expect((await save(ada, "x.txt", "x", "text/plain; <script>")).status).toBe(400);
		const huge = await ada.request("POST", "/api/files", bytes("x"), {
			"X-File-Name": "huge.bin",
			"Content-Length": String(200 * 1024 * 1024),
		});
		expect(huge.status).toBe(413);
	});

	it("refuses a file save from a tool origin", async () => {
		const tool = new Browser(api, "http://pdf-toolkit.tools.localhost:4174");
		tool.cookie = ada.cookie;
		expect((await save(tool, "x.pdf", "x")).status).toBe(403);
	});

	it("answers 404 or 400, not a failure, for an id or a name no row can hold", async () => {
		const headers = { "X-File-Name": "x.txt", "Content-Type": "text/plain" };
		for (const id of ["abc", "-".repeat(36), "%00", "%E0%A4%A"]) {
			expect((await ada.request("PUT", `/api/files/${id}`, bytes("x"), headers)).status).toBe(404);
			expect((await ada.request("GET", `/api/files/${id}`)).status).toBe(404);
			expect((await ada.request("DELETE", `/api/files/${id}`)).status).toBe(404);
		}
		expect((await save(ada, "x\u0000.txt", "x", "text/plain")).status).toBe(400);
	});
});

describe("cloud file contents", () => {
	let user: Browser;
	let userId: string;

	beforeAll(async () => {
		user = new Browser(api);
		userId = (await (await user.signUp("Hedy")).json()).user.id;
	});

	const sized = (name: string, length: number) => ({
		"X-File-Name": name,
		"Content-Type": "text/plain",
		"Content-Length": String(length),
	});

	const contents = async (id: string) => (await user.request("GET", `/api/files/${id}`)).text();

	const used = async () => (await (await user.request("GET", "/api/me")).json()).storage.used;

	it("stores a body of known length as it arrives, for a new file and a replaced one", async () => {
		const objects = api.files.objects.size;
		const saved = await user.request("POST", "/api/files", bytes("first"), sized("a.txt", 5));
		expect(saved.status).toBe(201);
		const file = await saved.json();
		expect(file.size).toBe(5);
		expect(await contents(file.id)).toBe("first");

		const replaced = await user.request(
			"PUT",
			`/api/files/${file.id}`,
			bytes("second"),
			sized("a.txt", 6),
		);
		expect(await replaced.json()).toMatchObject({ id: file.id, size: 6 });
		expect(await contents(file.id)).toBe("second");
		expect(api.files.objects.size).toBe(objects + 1);
		expect(await used()).toBe(6);
	});

	it("stores nothing of a body that is not of the size declared", async () => {
		const logged = vi.spyOn(console, "error").mockImplementation(() => {});
		const objects = api.files.objects.size;
		for (const size of [1, 9]) {
			const saved = await user.request("POST", "/api/files", bytes("four"), sized("b.txt", size));
			expect(saved.status).toBe(500);
		}
		logged.mockRestore();
		expect(api.files.objects.size).toBe(objects);
	});

	it("gives the storage nothing readable", async () => {
		const file = await (await save(user, "letter.txt", "a private letter")).json();
		const stored = api.files.objects.get(`users/${userId}/${file.id}`);
		expect(stored).toBeDefined();
		expect(new TextDecoder().decode(stored)).not.toContain("private");
	});

	it("refuses a save a full account declares, before storing anything", async () => {
		const before = await used();
		const file = await (await save(user, "c.txt", "kept")).json();
		await api.sql`UPDATE users SET storage_used = ${STORAGE_LIMIT} WHERE id = ${userId}`;
		const objects = api.files.objects.size;
		let read = false;
		const body = new ReadableStream<Uint8Array>(
			{
				pull(controller) {
					read = true;
					controller.enqueue(bytes("more"));
					controller.close();
				},
			},
			{ highWaterMark: 0 },
		);
		const unread: RequestInit & { duplex: "half" } = {
			method: "POST",
			headers: { Origin: ORIGIN, Cookie: user.cookie, ...sized("d.txt", 4) },
			body,
			duplex: "half",
		};
		const refused = await handleAccounts(new Request(`${ORIGIN}/api/files`, unread), api.context);
		expect(refused.status).toBe(413);
		expect((await refused.json()).error.message).toContain("1 GB");
		expect(read).toBe(false);

		const longer = await user.request(
			"PUT",
			`/api/files/${file.id}`,
			bytes("longer"),
			sized("c.txt", 6),
		);
		expect(longer.status).toBe(413);
		const shorter = await user.request(
			"PUT",
			`/api/files/${file.id}`,
			bytes("few"),
			sized("c.txt", 3),
		);
		expect(shorter.status).toBe(200);
		expect(api.files.objects.size).toBe(objects);
		await api.sql`UPDATE users SET storage_used = ${before + 3} WHERE id = ${userId}`;
	});

	it("keeps a file's contents when replacing it turns out not to fit", async () => {
		const file = await (await save(user, "e.txt", "old")).json();
		const before = await used();
		const objects = api.files.objects.size;
		const put = api.files.put;
		// Another save fills the account while this one is on its way.
		api.files.put = async (key, value) => {
			await api.sql`UPDATE users SET storage_used = ${STORAGE_LIMIT - 1} WHERE id = ${userId}`;
			return put.call(api.files, key, value);
		};
		const refused = await user.request(
			"PUT",
			`/api/files/${file.id}`,
			bytes("much longer"),
			sized("e.txt", 11),
		);
		api.files.put = put;
		expect(refused.status).toBe(413);
		expect(await contents(file.id)).toBe("old");
		expect(api.files.objects.size).toBe(objects);
		await api.sql`UPDATE users SET storage_used = ${before} WHERE id = ${userId}`;
	});

	it("keeps the file when its contents cannot be deleted", async () => {
		const file = await (await save(user, "f.txt", "stays")).json();
		const before = await used();
		const remove = api.files.delete;
		api.files.delete = async () => {
			throw new Error("R2 unavailable");
		};
		const logged = vi.spyOn(console, "error").mockImplementation(() => {});
		const failed = await user.request("DELETE", `/api/files/${file.id}`);
		api.files.delete = remove;
		expect(failed.status).toBe(500);
		expect(logged).toHaveBeenCalledOnce();
		logged.mockRestore();
		expect(await contents(file.id)).toBe("stays");
		expect(await used()).toBe(before);
		expect((await user.request("DELETE", `/api/files/${file.id}`)).status).toBe(204);
	});

	it("refuses a new file past the file limit and stores nothing", async () => {
		const full = new Browser(api);
		const { user: owner } = await (await full.signUp("Full")).json();
		await api.sql`
			INSERT INTO files (user_id, name, type, size)
			SELECT ${owner.id}, 'empty', 'text/plain', 0 FROM generate_series(1, ${FILE_LIMIT})`;
		const objects = api.files.objects.size;
		const refused = await save(full, "more.txt", "");
		expect(refused.status).toBe(413);
		expect(await refused.json()).toEqual({
			error: { code: "QUOTA_EXCEEDED", message: "An account can hold 10,000 cloud files" },
		});
		expect(api.files.objects.size).toBe(objects);
	});

	it("refuses saves from an account over its rate limit", async () => {
		api.limits.refused.add(`files:${userId}`);
		const refused = await save(user, "g.txt", "x");
		api.limits.refused.delete(`files:${userId}`);
		expect(refused.status).toBe(429);
		expect((await save(user, "g.txt", "x")).status).toBe(201);
	});
});

describe("telemetry", () => {
	it("writes events the tool declares, without user data", async () => {
		const tool = {
			...toolEntry("pdf-toolkit", "0".repeat(32), COMMIT_A),
			telemetry_events: ["merged"],
		};
		api.releases.set("production", {
			id: "r1",
			environment: "production",
			created_at: "2026-11-06T00:00:00Z",
			commit: COMMIT_A,
			origin: "build",
			from: null,
			tools: [tool],
		});
		const send = (body: unknown) => ada.request("POST", "/api/telemetry", body);
		expect((await send({ tool: "pdf-toolkit", name: "merged", props: { pages: 3 } })).status).toBe(
			204,
		);
		expect(api.events.at(-1)).toEqual({
			indexes: ["pdf-toolkit"],
			blobs: ["production", "pdf-toolkit", "merged", '{"pages":3}'],
			doubles: [1],
		});
		expect(JSON.stringify(api.events)).not.toContain(ada.cookie.split("=")[1] ?? "x");

		expect((await send({ tool: "pdf-toolkit", name: "undeclared" })).status).toBe(400);
		expect((await send({ tool: "unknown", name: "merged" })).status).toBe(400);
		expect((await send({ tool: "pdf-toolkit", name: "merged", props: { Bad: 1 } })).status).toBe(
			400,
		);
		expect(api.events).toHaveLength(1);
	});
});
