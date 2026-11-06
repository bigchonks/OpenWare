import { COMMIT_A, toolEntry } from "@suite/platform/testing";
import { beforeAll, describe, expect, it } from "vitest";
import { Browser, type TestApi, testApi } from "./api.ts";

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
