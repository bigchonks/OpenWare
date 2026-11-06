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

// The first test promotes a release to production and rolls it back, so these run one at a time.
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
	const multipart = Object.fromEntries(
		files.map((file) => [
			file.name,
			{ name: file.name, mimeType: "application/octet-stream", buffer: file.data },
		]),
	);
	const upload = await page.request.put(`${API}/builds/attacker/${build}`, {
		headers: AUTH,
		multipart,
	});
	expect(upload.ok()).toBe(true);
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

test("an open tool keeps its build after a release, and the next open loads the new one", async ({
	page,
}) => {
	await page.clock.install();
	await page.goto("/t/attacker");
	const frame = page.locator('iframe[data-tool="attacker"]');
	await page.frameLocator('iframe[data-tool="attacker"]').locator("#status").waitFor();
	const before = await frame.getAttribute("data-build");

	const after = await releaseVariant(page, `update ${Date.now()}`);
	expect(after).not.toBe(before);
	await page.clock.fastForward(11_000);
	await page.evaluate(() => window.dispatchEvent(new Event("focus")));

	await expect(page.getByText("A new version of Attacker is available.")).toBeVisible();
	await expect(frame).toHaveAttribute("data-build", before ?? "");

	// Back to the catalog without a page load: the workspace links home, the header links to Apps.
	await page.getByRole("link", { name: "Suite home" }).click();
	await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Apps" }).click();
	await page.getByRole("link", { name: "Attacker", exact: true }).first().click();
	await expect(frame).toHaveAttribute("data-build", after);
	await page.frameLocator('iframe[data-tool="attacker"]').locator("#status").waitFor();

	const rollback = await page.request.post(`${API}/environments/production/rollback`, {
		headers: AUTH,
		data: {},
	});
	expect(rollback.ok()).toBe(true);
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
