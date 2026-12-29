import { strFromU8, unzipSync } from "fflate";
import { beforeAll, describe, expect, it } from "vitest";
import { SESSION_COOKIE } from "../src/http.ts";
import { Browser, PASSWORD, type TestApi, testApi } from "./api.ts";

let api: TestApi;

beforeAll(async () => {
	api = await testApi();
});

const bytes = (text: string) => new TextEncoder().encode(text);

async function account(name: string) {
	const browser = new Browser(api);
	const { user } = await (await browser.signUp(name)).json();
	const save = async (file: string, contents: string) => {
		const headers = { "X-File-Name": encodeURIComponent(file), "Content-Type": "text/plain" };
		return (await browser.request("POST", "/api/files", bytes(contents), headers)).json();
	};
	const session = (title: string, state: unknown) =>
		browser.request("PUT", `/api/work-sessions/${crypto.randomUUID()}`, {
			tool: "press",
			title,
			state,
		});
	return { browser, id: user.id as string, save, session };
}

async function downloaded(browser: Browser) {
	const response = await browser.request("GET", "/api/account/data");
	expect(response.status).toBe(200);
	expect(response.headers.get("Content-Disposition")).toMatch(
		/^attachment; filename="openware-\d{4}-\d\d-\d\d\.zip"$/,
	);
	const files = unzipSync(new Uint8Array(await response.arrayBuffer()));
	return Object.fromEntries(Object.entries(files).map(([name, data]) => [name, strFromU8(data)]));
}

describe("downloading an account's data", () => {
	it("holds the account, every file and every session, and nobody else's", async () => {
		const ada = await account("Ada");
		const grace = await account("Grace");
		await grace.save("hers.txt", "hers");
		await ada.save("Report é.txt", "first");
		await ada.save("report é.txt", "second");
		await ada.save("../up\\and:over.txt", "third");
		await ada.save("con.txt", "fourth");
		await ada.save("empty", "");
		await ada.session("Letter", { pages: 2 });

		const { "Account.json": about, ...files } = await downloaded(ada.browser);
		expect(JSON.parse(about ?? "")).toMatchObject({ name: "Ada", email: ada.browser.email });
		expect(about).not.toContain("scrypt");
		expect(files).toEqual({
			"Files/report é.txt": "second",
			"Files/Report é (2).txt": "first",
			"Files/_up_and_over.txt": "third",
			"Files/_con.txt": "fourth",
			"Files/empty": "",
			"Sessions/Letter (press).json": '{"pages":2}',
		});
	});

	it("says which files could not be opened and holds the others", async () => {
		const ada = await account("Ada");
		const lost = await ada.save("lost.txt", "lost");
		await ada.save("kept.txt", "kept");
		api.files.objects.delete(`users/${ada.id}/${lost.id}`);
		const files = await downloaded(ada.browser);
		expect(files["Files/kept.txt"]).toBe("kept");
		expect(files["Files/lost.txt"]).toBeUndefined();
		expect(files["Missing files.txt"]).toContain("Files/lost.txt");
	});

	it("is only for the signed-in user, and is limited", async () => {
		expect((await new Browser(api).request("GET", "/api/account/data")).status).toBe(401);
		const ada = await account("Ada");
		api.limits.refused.add(`download:${ada.id}`);
		expect((await ada.browser.request("GET", "/api/account/data")).status).toBe(429);
	});
});

describe("deleting an account", () => {
	const rows = async (id: string) => {
		const [row] = await api.sql`SELECT
			(SELECT count(*) FROM users WHERE id = ${id}) + (SELECT count(*) FROM files WHERE user_id = ${id})
			+ (SELECT count(*) FROM sessions WHERE user_id = ${id})
			+ (SELECT count(*) FROM work_sessions WHERE user_id = ${id}) AS rows`;
		return Number(row?.rows);
	};
	const stored = (id: string) =>
		[...api.files.objects.keys()].filter((key) => key.startsWith(`users/${id}/`)).length;

	it("takes the password, and then removes everything the account held", async () => {
		const ada = await account("Ada");
		const grace = await account("Grace");
		await grace.save("hers.txt", "hers");
		await ada.save("one.txt", "one");
		await ada.session("Letter", {});
		const phone = new Browser(api);
		await phone.signInWithPassword(ada.browser.email, PASSWORD);

		for (const body of [{}, { password: "not the password" }, { email: ada.browser.email }])
			expect((await ada.browser.request("DELETE", "/api/account", body)).status).toBe(400);
		expect(stored(ada.id)).toBe(2);

		const gone = await ada.browser.request("DELETE", "/api/account", { password: PASSWORD });
		expect(gone.status).toBe(204);
		expect(gone.headers.get("Set-Cookie")).toContain(`${SESSION_COOKIE}=;`);
		expect([await rows(ada.id), stored(ada.id)]).toEqual([0, 0]);
		expect(await phone.json("GET", "/api/me")).toMatchObject({ user: null });
		expect((await phone.signInWithPassword(ada.browser.email, PASSWORD)).status).toBe(400);
		expect(api.fixtures.mailbox(ada.browser.email).at(-1)?.subject).toContain("was deleted");
		expect(await grace.browser.json("GET", "/api/files")).toHaveLength(1);
	});

	it("takes the address of an account that signs in with Google alone", async () => {
		const ada = new Browser(api);
		await ada.google("ada.only@example.com");
		const wrong = await ada.request("DELETE", "/api/account", { email: "eve@example.com" });
		expect(wrong.status).toBe(400);
		const gone = await ada.request("DELETE", "/api/account", { email: " Ada.Only@example.com " });
		expect(gone.status).toBe(204);
		expect(await ada.json("GET", "/api/me")).toMatchObject({ user: null });
	});

	it("keeps the account when its files could not be deleted", async () => {
		const ada = await account("Ada");
		await ada.save("one.txt", "one");
		const remove = api.files.delete;
		api.files.delete = async () => {
			throw new Error("The storage is down");
		};
		const failed = await ada.browser.request("DELETE", "/api/account", { password: PASSWORD });
		api.files.delete = remove;
		expect(failed.status).toBe(500);
		expect((await ada.browser.json("GET", "/api/me")).user).toMatchObject({ id: ada.id });
		expect(
			(await ada.browser.request("DELETE", "/api/account", { password: PASSWORD })).status,
		).toBe(204);
	});

	it("is refused from another site and to someone signed out", async () => {
		const ada = await account("Ada");
		const tool = new Browser(api, "http://press.tools.localhost:4174");
		tool.cookie = ada.browser.cookie;
		expect((await tool.request("DELETE", "/api/account", { password: PASSWORD })).status).toBe(403);
		const nobody = new Browser(api);
		expect((await nobody.request("DELETE", "/api/account", { password: "x" })).status).toBe(401);
	});
});
