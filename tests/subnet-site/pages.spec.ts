import { expectAccessible } from "@openware/e2e";
import { expect, type Page, test } from "@playwright/test";

// The built subnet site, served by `vite preview`, against fixed coordinator and release service
// answers, so every page renders the same data in every browser.
const SITE = "http://127.0.0.1:4177";
const COMMIT = "a".repeat(40);
const ROUND = {
	number: 3,
	status: "finalized",
	opens_at: "2026-11-05T09:00:00+00:00",
	closes_at: "2026-11-05T09:15:00+00:00",
	length_seconds: 900,
	late: false,
	main_commit: COMMIT,
	main_commit_after: "b".repeat(40),
};
const RECORD = {
	seq: 0,
	kind: "merge",
	round: 3,
	body: {
		project: "pdf-toolkit",
		submission_id: "sub-1",
		hotkey: "5Fminer",
		commit: "b".repeat(40),
		criteria: [],
		bugs: ["pdf.split.bug-empty"],
	},
	prev_hash: "0".repeat(64),
	hash: "c".repeat(64),
	signature: "",
	signer: "5Fcoordinator",
};
const RELEASE = {
	id: "20261105T090000Z-abcdef01",
	created_at: "2026-11-05T09:00:00.000Z",
	commit: COMMIT,
	origin: "build",
	from: null,
	tools: [{ id: "pdf-toolkit", name: "PDF toolkit", build: "d".repeat(32), commit: COMMIT }],
};

const COORDINATOR: Record<string, unknown> = {
	"/v1/info": {
		version: "0.1.0",
		netuid: 2,
		coordinator_hotkey: "5Fcoordinator",
		main_commit: COMMIT,
	},
	"/v1/rounds/current": {
		...ROUND,
		number: 4,
		status: "open",
		projects_per_miner: 1,
		miners_per_project: 30,
		miners: { "pdf-toolkit": 2 },
	},
	"/v1/rounds": [{ ...ROUND, validators: 2, submissions: { merged: 1 } }],
	"/v1/rounds/3": {
		...ROUND,
		validators: [{ hotkey: "5Fvalidator", stake: 1000 }],
		finalized_at: null,
		ledger: [RECORD],
	},
	"/v1/ledger/head": { seq: 0, hash: RECORD.hash },
	"/v1/ledger": [RECORD],
	"/v1/spec": {
		main_commit: COMMIT,
		projects: {
			"pdf-toolkit": {
				name: "PDF toolkit",
				description: "Split PDFs.",
				emission_share: 1,
				paused: false,
				features: [
					{
						id: "pdf.workspace",
						priority: 1,
						value: 100,
						depends_on: [],
						summary: "Open a PDF",
						criteria: [{ id: "pdf.workspace.open", met: true }],
					},
					{
						id: "pdf.split",
						priority: 1,
						value: 100,
						depends_on: ["pdf.workspace"],
						summary: "Extract pages",
						criteria: [
							{ id: "pdf.split.ranges", met: true },
							{ id: "pdf.split.each", met: false },
						],
					},
				],
				bugs: [
					{
						id: "pdf.split.bug-empty",
						feature: "pdf.split",
						severity: "high",
						summary: "An empty range downloads nothing",
						given: "alpha.pdf is open",
						when: "the user splits an empty range",
						// biome-ignore lint/suspicious/noThenProperty: the field of a scenario in the coordinator's answer.
						then: "a message says the range is empty",
						fixed: true,
					},
				],
			},
		},
	},
	"/v1/spec/pdf-toolkit": {
		main_commit: COMMIT,
		project: "pdf-toolkit",
		interface: ["One document at a time."],
		features: {
			"pdf.workspace": { criteria: [], controls: [], commands: [] },
			"pdf.split": {
				criteria: [
					{
						id: "pdf.split.ranges",
						given: "alpha.pdf is open",
						when: "the user splits pages 1 to 2",
						// biome-ignore lint/suspicious/noThenProperty: the field of a scenario in the coordinator's answer.
						then: "the downloaded PDF has 2 pages",
					},
				],
				controls: [{ role: "button", name: "Split", dialog: "Split pages", command: "split" }],
				commands: [
					{
						id: "split",
						summary: "Splits the document",
						args: [{ name: "every", about: "pages in each file", default: 1, min: 1, max: 9 }],
						shortcut: ["Ctrl+Shift+S"],
					},
				],
			},
		},
	},
	"/v1/scores": {
		scores: [{ hotkey: "5Fminer", project: "pdf-toolkit", score: 0.8 }],
		weights: { "5Fminer": 1 },
	},
	"/v1/admin/session": { release_token: "release" },
	"/v1/controls": { paused_projects: [], banned_coldkeys: [] },
	"/v1/dashboard": {
		merges: [],
		rounds: [{ ...ROUND, validators: 2, submissions: { merged: 1 } }],
		audits: [
			{
				submission_id: "sub-1",
				project: "pdf-toolkit",
				commit: "b".repeat(40),
				round: 3,
				status: "done",
				severity: "medium",
				findings: [
					{ severity: "medium", file: "tools/pdf-toolkit/src/a.ts", summary: "No size limit" },
				],
				message: "",
				merged: true,
				created_at: "2026-11-05T09:20:00+00:00",
			},
		],
		owner_merges: [
			{
				id: 1,
				project: "pdf-toolkit",
				status: "merged",
				reason: "Foundation",
				message: "",
				commit: "c".repeat(40),
				recorded: true,
				criteria: ["pdf.merge.add"],
				bugs: [],
				reopened_criteria: [],
				reopened_bugs: [],
				created_at: "2026-11-05T09:10:00+00:00",
			},
		],
		audit_model: {
			configured: true,
			api: "anthropic",
			url: "",
			model: "claude-opus-5-5",
			settings: {},
			key_set: true,
			key_ending: "cdef",
		},
	},
};
const RELEASES = {
	environments: {
		staging: { current: RELEASE, history: [RELEASE.id] },
		production: { current: null, history: [] },
	},
	schedule: { enabled: true, hours_utc: [9] },
	last_promoted: null,
	disabled_tools: [],
	reviews: {},
	held: [],
};

const ASSISTANT = {
	assistant: {
		configured: true,
		api: "openai",
		url: "https://models.test/v1",
		model: "test-model",
		settings: {},
		prices: { input: 0.3, cached: 0.006, output: 1.2 },
		key_ending: "cdef",
	},
};

/** What the release service answers the owner page, by path. */
const OWNER: Record<string, unknown> = {
	"/admin/assistant": ASSISTANT,
	"/admin/credits": { credits: { free: 500, openware: 3000 } },
};

async function stubApis(page: Page): Promise<void> {
	await page.route("http://127.0.0.1:8000/**", (route) => {
		const path = new URL(route.request().url()).pathname;
		const body = COORDINATOR[path];
		return body === undefined
			? route.fulfill({ status: 404, json: { detail: "Not found" } })
			: route.fulfill({ json: body, headers: { "Access-Control-Allow-Origin": "*" } });
	});
	await page.route("http://127.0.0.1:4176/**", (route) =>
		route.fulfill({
			json: OWNER[new URL(route.request().url()).pathname] ?? RELEASES,
			headers: {
				"Access-Control-Allow-Origin": SITE,
				"Access-Control-Allow-Headers": "Authorization, Content-Type",
			},
		}),
	);
}

test.beforeEach(async ({ page }) => {
	await stubApis(page);
});

test("the overview shows the round, the apps and the latest merges", async ({ page }) => {
	await page.goto(`${SITE}/#/`);
	await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
	await expect(page.getByRole("link", { name: "Round 4" })).toBeVisible();
	await expect(page.getByText("2 submissions so far, up to 30 for each app")).toBeVisible();
	await expect(page.getByText("PDF toolkit, 0 criteria met")).toBeVisible();
	await expect(page.getByText("66%")).toBeVisible();
	await expect(page).toHaveTitle("Openware subnet");
	await expectAccessible(page);
});

test("the Spec page shows how complete each app is", async ({ page }) => {
	await page.goto(`${SITE}/#/`);
	await page.getByRole("link", { name: "Spec" }).click();
	await expect(page.getByText("66% complete")).toBeVisible();
	await expect(page.getByText("1 of 2 features complete")).toBeVisible();
	await expect(page.getByRole("link", { name: "Spec" })).toHaveAttribute("aria-current", "page");
	await expect(page).toHaveTitle("Spec · Openware subnet");
	await expect(page.getByRole("main")).toBeFocused();
	await expectAccessible(page);
});

test("the ledger and a round show what was merged", async ({ page }) => {
	await page.goto(`${SITE}/#/ledger`);
	await expect(
		page.getByText("Merged sub-1 into pdf-toolkit as bbbbbbbb, 0 criteria and 1 bugs"),
	).toBeVisible();
	await expectAccessible(page);

	await page.goto(`${SITE}/#/rounds/3`);
	await expect(page.getByRole("heading", { name: "Round 3" })).toBeVisible();
	await expect(page.getByRole("heading", { name: "Merges" })).toBeVisible();
	await expect(page).toHaveTitle("Round 3 · Openware subnet");
	await expectAccessible(page);
});

test("the scores page ranks the miners of each app", async ({ page }) => {
	await page.goto(`${SITE}/#/scores`);
	await expect(page.getByRole("table", { name: "Miner scores for PDF toolkit" })).toBeVisible();
	await expectAccessible(page);
});

test("an app's spec opens from the Spec page and reads feature by feature", async ({ page }) => {
	await page.goto(`${SITE}/#/spec`);
	await page.getByRole("link", { name: "PDF toolkit" }).click();
	await expect(page).toHaveTitle("PDF toolkit · Openware subnet");
	await expect(page.getByText("An empty range downloads nothing")).toBeVisible();
	await expect(page.getByText("One document at a time.")).toBeVisible();
	await expectAccessible(page);

	const features = page.getByRole("navigation", { name: "Features", exact: true });
	await features.getByRole("button", { name: "Ready" }).click();
	await expect(features.getByRole("link")).toHaveCount(1);
	await features.getByRole("link", { name: "Split" }).click();
	await expect(page).toHaveTitle("Split · PDF toolkit · Openware subnet");
	await expect(page.getByRole("heading", { name: "Split", exact: true })).toBeVisible();
	await expect(page.getByText("the downloaded PDF has 2 pages")).toBeVisible();
	await expect(page.getByRole("article")).toBeFocused();
	await page.getByText("1 command").click();
	await expect(page.getByText("(default 1; 1 to 9)")).toBeVisible();
	await page.getByText("1 control").click();
	await expect(page.getByRole("cell", { name: "Split pages dialog" })).toBeVisible();
	await expectAccessible(page);

	await page.getByRole("link", { name: "Workspace" }).last().click();
	await expect(page.getByRole("heading", { name: "Workspace", exact: true })).toBeVisible();
	await page.goBack();
	await expect(page.getByRole("heading", { name: "Split", exact: true })).toBeVisible();
});

test("on a phone a feature is read on its own, with a way back to the list", async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 800 });
	await page.goto(`${SITE}/#/spec/pdf-toolkit`);
	const features = page.getByRole("navigation", { name: "Features", exact: true });
	await features.getByRole("link", { name: "Split" }).click();
	await expect(features).toBeHidden();
	await expect(page.getByRole("heading", { name: "Split", exact: true })).toBeInViewport();
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
	await page.getByRole("link", { name: "All PDF toolkit features" }).click();
	await expect(features).toBeVisible();
});

test("the owner signs in with one key and finds each part of the page", async ({ page }) => {
	await page.goto(`${SITE}/#/`);
	await expect(page.getByRole("navigation", { name: "Site" }).getByText("Owner")).toHaveCount(0);
	await page.goto(`${SITE}/#/owner`);
	await expectAccessible(page);
	await page.getByLabel("Owner key").fill("admin");
	await page.getByRole("button", { name: "Sign in" }).click();
	await expect(page.getByText("Nothing needs your attention.")).toBeVisible();
	await expect(page.getByText("test-model")).toBeVisible();
	await expectAccessible(page);

	const sections = page.getByRole("navigation", { name: "Owner sections" });
	await sections.getByRole("link", { name: "Merges" }).click();
	await expect(page.getByText("No size limit")).toBeVisible();
	await expect(page.getByText("Criteria met: pdf.merge.add")).toBeVisible();

	await page.reload();
	await expect(page.getByText("No size limit")).toBeVisible();
	await page.getByRole("button", { name: "Sign out" }).click();
	await expect(page.getByLabel("Owner key")).toHaveValue("");
});

test("the owner's sections hold the releases, models and controls", async ({ page }) => {
	await page.goto(`${SITE}/#/owner/releases`);
	await page.getByLabel("Owner key").fill("admin");
	await page.getByRole("button", { name: "Sign in" }).click();
	await expect(page.getByRole("heading", { name: "Staging" })).toBeVisible();
	await expect(page.getByRole("row", { name: /PDF toolkit None/ })).toBeVisible();
	await expect(page.getByRole("button", { name: "Review promotion" })).toBeVisible();
	await expect(page.getByLabel("Tool ID").locator("option")).toHaveText([
		"Choose a tool",
		"pdf-toolkit",
	]);
	await expectAccessible(page);

	const sections = page.getByRole("navigation", { name: "Owner sections" });
	await sections.getByRole("link", { name: "AI and credits" }).click();
	await expect(
		page.getByText(/^The assistant uses test-model, with the key ending in cdef/),
	).toBeVisible();
	await sections.getByRole("link", { name: "Emergency controls" }).click();
	await expect(page.getByLabel("Project ID").locator("option")).toHaveText([
		"Choose a project",
		"pdf-toolkit",
	]);
	await expectAccessible(page);
});

test("the guides read on the site, with their sections and code to copy", async ({ page }) => {
	await page.goto(`${SITE}/#/guides`);
	await expectAccessible(page);
	await page.getByRole("link", { name: "Miner guide" }).click();
	await expect(page.getByRole("heading", { level: 1 })).toHaveText("Miner guide");
	await expect(page).toHaveTitle("Miner guide · Guides · Openware subnet");
	await expect(page.getByRole("button", { name: "Copy" }).first()).toBeVisible();
	await expectAccessible(page);

	const sections = page.getByRole("navigation", { name: "On this page" });
	await sections.getByRole("link", { name: "3. Register" }).click();
	const register = page.getByRole("heading", { name: "3. Register" });
	await expect(register).toBeFocused();
	await expect(register).toBeInViewport();
	await expect(page).toHaveURL(/#\/guides\/miner\/3-register$/);
});

test("a guide's diagrams are drawn", async ({ page }) => {
	await page.goto(`${SITE}/#/guides/architecture`);
	// The program that draws them is large, and loads only here.
	await expect(page.locator("[data-diagram] svg")).toHaveCount(4, { timeout: 20_000 });
});

test("on a phone a guide fits the screen and leads back to the list", async ({ page }) => {
	await page.setViewportSize({ width: 360, height: 740 });
	await page.goto(`${SITE}/#/guides/validator`);
	await expect(page.getByRole("heading", { name: "Requirements" })).toBeVisible();
	const wider = await page.evaluate(
		() => document.documentElement.scrollWidth - document.documentElement.clientWidth,
	);
	expect(wider).toBe(0);
	await page.getByRole("link", { name: "All guides" }).click();
	await expect(page.getByRole("heading", { level: 1 })).toHaveText("Guides");
});

test("an app that is not finished has its stage on its icon", async ({ page }) => {
	await page.goto(`${SITE}/#/spec`);
	await expect(page.locator(".app-tile__stage")).toHaveText(["Beta"]);
});
