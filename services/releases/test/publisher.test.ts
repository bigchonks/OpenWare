import { createHash } from "node:crypto";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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

/**
 * A release service that notes what it is sent and whose staging release holds `staging`. With
 * `signing`, it has a signing key and signs every download with the same signature.
 */
function service(staging: { id: string }[], signing = true): Sent[] {
	const sent: Sent[] = [];
	vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
		const path = new URL(url).pathname;
		const body = typeof init.body === "string" ? JSON.parse(init.body) : undefined;
		sent.push({ method: init.method ?? "GET", path, body });
		const state = { environments: { staging: { current: { tools: staging } } } };
		if (path === "/admin/signing-key" && !signing) return new Response("{}", { status: 404 });
		if (path === "/admin/sign") return Response.json({ signature: "ab".repeat(64) });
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
			expect.stringMatching(/^\/admin\/builds\/demo\/[0-9a-f]{32}\/files\/index\.html$/),
			expect.stringMatching(/^\/admin\/builds\/demo\/[0-9a-f]{32}$/),
			expect.stringMatching(/^\/admin\/builds\/openware\/[0-9a-f]{32}\/files\/downloads\.json$/),
			expect.stringMatching(
				/^\/admin\/builds\/openware\/[0-9a-f]{32}\/files\/openware-linux-x86_64\.tar\.gz$/,
			),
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
		const uploads = sent.filter((call) => call.method === "PUT");
		expect(uploads.every((call) => call.path.startsWith("/admin/builds/openware/"))).toBe(true);
		const release = sent.find((call) => call.path === "/admin/releases")?.body as {
			tools: { id: string; build?: string }[];
		};
		expect(release.tools.map((tool) => tool.id)).toEqual(["other", "demo", "openware"]);
		expect(release.tools[2]?.build).toMatch(/^[0-9a-f]{32}$/);
		expect(release.tools[1]).toEqual({ id: "demo" });
	});

	it("has the service sign unsigned downloads before their build is made", async () => {
		const root = tree();
		const dist = join(root, "apps/desktop/dist");
		const sha256 = createHash("sha256").update("app").digest("hex");
		const listed = [
			{ os: "linux", arch: "x86_64", file: "openware-linux-x86_64.tar.gz", size: 3, sha256 },
		];
		writeFileSync(join(dist, "downloads.json"), JSON.stringify(listed));
		writeFileSync(join(dist, "version.txt"), "0.4.21\n");
		const sent = service([]);
		await publishWorkingTree({ ...options, root, only: ["openware"] });
		const asked = sent.find((call) => call.path === "/admin/sign");
		expect(asked?.body).toEqual({
			tool: "openware",
			version: "0.4.21",
			os: "linux",
			arch: "x86_64",
			sha256,
		});
		const written = JSON.parse(readFileSync(join(dist, "downloads.json"), "utf8"));
		expect(written[0].signature).toBe("ab".repeat(64));
		const release = sent.find((call) => call.path === "/admin/releases")?.body as {
			tools: { downloads: { signature: string }[] }[];
		};
		expect(release.tools[0]?.downloads[0]?.signature).toBe("ab".repeat(64));
	});

	it("leaves downloads unsigned when the service has no signing key", async () => {
		const root = tree();
		const dist = join(root, "apps/desktop/dist");
		const sha256 = createHash("sha256").update("app").digest("hex");
		const listed = [
			{ os: "linux", arch: "x86_64", file: "openware-linux-x86_64.tar.gz", size: 3, sha256 },
		];
		writeFileSync(join(dist, "downloads.json"), JSON.stringify(listed));
		writeFileSync(join(dist, "version.txt"), "0.4.21\n");
		const sent = service([], false);
		await publishWorkingTree({ ...options, root, only: ["openware"] });
		expect(sent.some((call) => call.path === "/admin/sign")).toBe(false);
		expect(
			JSON.parse(readFileSync(join(dist, "downloads.json"), "utf8"))[0].signature,
		).toBeUndefined();
	});

	it("refuses to publish a tool the tree has no build of", async () => {
		const sent = service([]);
		await expect(
			publishWorkingTree({ ...options, root: tree(), only: ["absent"] }),
		).rejects.toThrow("No build in the working tree for absent");
		expect(sent).toEqual([]);
	});
});
