import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";

// Runs against the local Worker stack from playwright.config.ts, which publishes the working tree
// through the release service, with the admin token below.
const API = "http://127.0.0.1:4176/admin";
const AUTH = { Authorization: "Bearer local-admin" };
const FIXTURE = join(import.meta.dirname, "../security/tools/attacker");

interface ToolEntry {
	id: string;
	build: string;
	[field: string]: unknown;
}

const sha256 = (data: Buffer | string) => createHash("sha256").update(data).digest("hex");

// The first test promotes a release to production and rolls it back, so the tests of this file run
// in order in one worker. That orders them within one browser project only: the projects share the
// stack, so another project's copy of the first test can promote or roll back while this one runs.
test.describe.configure({ mode: "default" });

/** Uploads a variant of the attacker fixture and releases it to staging and production. */
async function releaseVariant(page: Page, marker: string): Promise<string> {
	const files = readdirSync(FIXTURE).map((name) => {
		const data = readFileSync(join(FIXTURE, name));
		return {
			name,
			data: name === "attack.js" ? Buffer.concat([data, Buffer.from(`\n// ${marker}\n`)]) : data,
		};
	});
	const listing = files
		.sort((a, b) => (a.name < b.name ? -1 : 1))
		.map((file) => `${sha256(file.data)} ${file.name}\n`)
		.join("");
	const build = sha256(listing).slice(0, 32);
	const address = `${API}/builds/attacker/${build}`;
	const listed = files.map(({ name, data }) => ({
		path: name,
		sha256: sha256(data),
		size: data.byteLength,
	}));
	for (const [index, { path, sha256: hash }] of listed.entries()) {
		const sent = await page.request.put(`${address}/files/${path}?sha256=${hash}`, {
			headers: { ...AUTH, "Content-Type": "application/octet-stream" },
			data: files[index]?.data,
		});
		expect(sent.ok()).toBe(true);
	}
	const made = await page.request.put(address, { headers: AUTH, data: { files: listed } });
	expect(made.ok()).toBe(true);
	const state = await (await page.request.get(`${API}/state`, { headers: AUTH })).json();
	const current = state.environments.staging.current;
	const tools = current.tools.map((tool: ToolEntry) =>
		tool.id === "attacker" ? { ...tool, build } : tool,
	);
	const release = await page.request.post(`${API}/releases`, {
		headers: AUTH,
		data: { commit: current.commit, tools },
	});
	expect(release.ok()).toBe(true);
	expect((await page.request.post(`${API}/promote`, { headers: AUTH })).ok()).toBe(true);
	return build;
}

let promoted = false;

// Production gets its earlier release back in a hook, not in the test: a test that times out is
// still waiting on its page when hooks run, and its own cleanup would only run after the fixtures
// are gone.
test.afterEach(async ({ request }) => {
	if (!promoted) return;
	promoted = false;
	const rollback = await request.post(`${API}/environments/production/rollback`, {
		headers: AUTH,
		data: {},
	});
	expect(rollback.ok(), "production rolled back").toBe(true);
});

test("an open tool keeps its build after a release, and the next open loads the new one", async ({
	page,
}) => {
	await page.clock.install();
	await page.goto("/t/attacker");
	const frame = page.locator('iframe[data-tool="attacker"]');
	await page.frameLocator('iframe[data-tool="attacker"]').locator("#status").waitFor();
	const before = await frame.getAttribute("data-build");

	const after = await releaseVariant(page, `update ${Date.now()}`);
	promoted = true;
	expect(after).not.toBe(before);
	await page.clock.fastForward(11_000);
	await page.evaluate(() => window.dispatchEvent(new Event("focus")));

	await expect(page.getByText("A new version of Attacker is available.")).toBeVisible();
	await expect(frame).toHaveAttribute("data-build", before ?? "");

	// A new session from the sidebar, without a page load, loads the new version, and the
	// session already open keeps the one it started with.
	const sidebar = page.getByRole("complementary", { name: "Sidebar" });
	await sidebar.getByRole("button", { name: "New session" }).click();
	await sidebar.getByRole("link", { name: "New Attacker session" }).click();
	const shown = '.workspace__session[data-shown] iframe[data-tool="attacker"]';
	await expect(page.locator(shown)).toHaveAttribute("data-build", after);
	await expect(frame.first()).toHaveAttribute("data-build", before ?? "");
	await page.frameLocator(shown).locator("#status").waitFor();
});

test("the update feed answers an app's release entry at absolute addresses", async ({
	request,
}) => {
	for (const [shell, tools] of [
		["http://app.localhost:4173", "tools"],
		["http://staging.app.localhost:4173", "staging-tools"],
	]) {
		const manifest = await (await request.get(`${shell}/releases/current.json`)).json();
		const entry = manifest.release.tools.find((tool: ToolEntry) => tool.id === "example");
		const response = await request.get(`${shell}/releases/apps/example.json`);
		expect(response.status()).toBe(200);
		expect(response.headers()["content-type"]).toBe("application/json");
		expect(response.headers()["cache-control"]).toBe("no-store");
		expect(await response.json()).toEqual({
			id: "example",
			name: entry.name,
			version: entry.version ?? null,
			page: `${shell}/apps/example`,
			changes: entry.changes ?? [],
			downloads: (entry.downloads ?? []).map(
				({ file, ...download }: { file: string; [field: string]: unknown }) => ({
					...download,
					url: `http://example.${tools}.localhost:4174/${entry.build}/${file}`,
				}),
			),
		});
		for (const path of ["missing.json", "example", "example.txt"]) {
			const missing = await request.get(`${shell}/releases/apps/${path}`);
			expect(missing.status(), path).toBe(404);
			expect(await missing.json()).toEqual({ error: "Unknown app" });
		}
	}
});

test("a tool turned off while open is removed from the page", async ({ page }) => {
	await page.clock.install();
	await page.goto("/t/attacker");
	await page.frameLocator('iframe[data-tool="attacker"]').locator("#status").waitFor();
	await page.route("**/releases/current.json", async (route) => {
		const response = await route.fetch();
		const body = await response.json();
		body.release.tools = body.release.tools.filter((tool: ToolEntry) => tool.id !== "attacker");
		await route.fulfill({ response, json: body });
	});
	await page.clock.fastForward(11_000);
	await page.evaluate(() => window.dispatchEvent(new Event("focus")));
	await expect(page.getByRole("alert")).toHaveText("Attacker has been turned off.");
	await expect(page.locator('iframe[data-tool="attacker"]')).toHaveCount(0);
});
