import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { publishWorkingTree } from "../src/local/publisher.ts";

const REPO = resolve(import.meta.dirname, "../../..");

/** A repository with a built tool, `demo`, and a packaged Openware app. */
function tree(): string {
	const root = mkdtempSync(join(tmpdir(), "openware-publish-"));
	onTestFinished(() => rmSync(root, { recursive: true, force: true }));
	cpSync(join(REPO, "schemas"), join(root, "schemas"), { recursive: true });
	mkdirSync(join(root, "product"));
	mkdirSync(join(root, "tools/demo/dist"), { recursive: true });
	mkdirSync(join(root, "apps/desktop/dist"), { recursive: true });
	writeFileSync(
		join(root, "product/projects.yaml"),
		"projects:\n  - id: demo\n    paths: [tools/demo/**]\n    emission_share: 1\n" +
			"    allowed_capabilities: []\n    allowed_packages: []\n",
	);
	writeFileSync(join(root, "tools/demo/tool.yaml"), "id: demo\nname: Demo\ncapabilities: []\n");
	writeFileSync(join(root, "tools/demo/dist/index.html"), "<!doctype html>");
	writeFileSync(join(root, "apps/desktop/dist/openware-linux-x86_64.tar.gz"), "app");
	writeFileSync(join(root, "apps/desktop/dist/downloads.json"), "[]");
	return root;
}

interface Sent {
	method: string;
	path: string;
	body: unknown;
}

/** A release service that notes what it is sent and whose staging release holds `staging`. */
function service(staging: { id: string }[]): Sent[] {
	const sent: Sent[] = [];
	vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
		const path = new URL(url).pathname;
		const body = typeof init.body === "string" ? JSON.parse(init.body) : undefined;
		sent.push({ method: init.method ?? "GET", path, body });
		const state = { environments: { staging: { current: { tools: staging } } } };
		return Response.json(path === "/admin/state" ? state : {});
	});
	return sent;
}

const options = { api: "http://release.test", token: "t", fixtures: false, promote: false };

describe("publishing the working tree", () => {
	afterEach(() => vi.unstubAllGlobals());

	it("replaces the whole staging release with the tree's builds", async () => {
		const sent = service([{ id: "other" }]);
		expect(await publishWorkingTree({ ...options, root: tree() })).toEqual(["demo", "openware"]);
		expect(sent.filter((call) => call.method === "PUT").map((call) => call.path)).toEqual([
			expect.stringMatching(/^\/admin\/builds\/demo\/[0-9a-f]{32}$/),
			expect.stringMatching(/^\/admin\/builds\/openware\/[0-9a-f]{32}$/),
		]);
		const release = sent.find((call) => call.path === "/admin/releases")?.body as {
			tools: { id: string }[];
		};
		expect(release.tools.map((tool) => tool.id)).toEqual(["demo", "openware"]);
		expect(sent.some((call) => call.path === "/admin/promote")).toBe(false);
	});

	it("publishes one tool alone and keeps every other entry of staging", async () => {
		const sent = service([{ id: "other" }, { id: "openware" }, { id: "demo" }]);
		const published = await publishWorkingTree({ ...options, root: tree(), only: ["openware"] });
		expect(published).toEqual(["openware"]);
		expect(sent.filter((call) => call.method === "PUT")).toHaveLength(1);
		const release = sent.find((call) => call.path === "/admin/releases")?.body as {
			tools: { id: string; build?: string }[];
		};
		expect(release.tools.map((tool) => tool.id)).toEqual(["other", "demo", "openware"]);
		expect(release.tools[2]?.build).toMatch(/^[0-9a-f]{32}$/);
		expect(release.tools[1]).toEqual({ id: "demo" });
	});

	it("refuses to publish a tool the tree has no build of", async () => {
		const sent = service([]);
		await expect(
			publishWorkingTree({ ...options, root: tree(), only: ["absent"] }),
		).rejects.toThrow("No build in the working tree for absent");
		expect(sent).toEqual([]);
	});
});
