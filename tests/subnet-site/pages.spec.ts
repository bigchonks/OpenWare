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
	"/v1/rounds/current": { ...ROUND, number: 4, status: "open", upload_price_rao: 10_000_000 },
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
				emission_share: 1,
				paused: false,
				features: [
					{
						id: "pdf.split",
						priority: 1,
						depends_on: ["pdf.workspace"],
						summary: "Extract pages",
						criteria: [{ id: "pdf.split.ranges", met: true }],
					},
				],
				bugs: [
					{
						id: "pdf.split.bug-empty",
						feature: "pdf.split",
						severity: "high",
						summary: "An empty range downloads nothing",
						fixed: true,
					},
				],
			},
		},
	},
	"/v1/scores": {
		scores: [{ hotkey: "5Fminer", project: "pdf-toolkit", score: 0.8 }],
		weights: { "5Fminer": 1 },
	},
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

test("public pages show the round, spec state, ledger and scores", async ({ page }) => {
	await page.goto(`${SITE}/#/`);
	await expect(page.getByRole("heading", { name: "Subnet overview" })).toBeVisible();
	await expect(page.getByRole("link", { name: "4", exact: true })).toBeVisible();
	await expect(page).toHaveTitle("Openware subnet");
	await expectAccessible(page);

	await page.getByRole("link", { name: "Spec" }).click();
	await expect(page.getByText("An empty range downloads nothing")).toBeVisible();
	await expect(page.getByText("Depends on pdf.workspace")).toBeVisible();
	await expect(page.getByRole("link", { name: "Spec" })).toHaveAttribute("aria-current", "page");
	await expect(page).toHaveTitle("Spec · Openware subnet");
	await expect(page.getByRole("main")).toBeFocused();
	await expectAccessible(page);

	await page.getByRole("link", { name: "Ledger" }).click();
	await expect(
		page.getByText("Merged sub-1 into pdf-toolkit as bbbbbbbb, 0 criteria and 1 bugs"),
	).toBeVisible();
	await expectAccessible(page);

	await page.goto(`${SITE}/#/rounds/3`);
	await expect(page.getByRole("heading", { name: "Round 3" })).toBeVisible();
	await expect(page.getByRole("heading", { name: "Merges" })).toBeVisible();
	await expect(page).toHaveTitle("Round 3 · Openware subnet");
	await expectAccessible(page);

	await page.getByRole("link", { name: "Scores" }).click();
	await expect(page.getByRole("table", { name: "Miner scores for pdf-toolkit" })).toBeVisible();
	await expectAccessible(page);
});

test("the owner page loads audits and releases once the tokens are entered", async ({ page }) => {
	const ownerCalls: string[] = [];
	page.on("request", (request) => {
		const { pathname } = new URL(request.url());
		if (pathname === "/v1/dashboard" || pathname.startsWith("/admin/")) ownerCalls.push(pathname);
	});
	await page.goto(`${SITE}/#/owner`);
	await expect(page.getByText("Enter the release service token to see this section.")).toHaveCount(
		3,
	);
	await expect(page.getByRole("heading", { name: "Project merges" })).toBeVisible();
	expect(ownerCalls).toEqual([]);
	await page.getByLabel("Coordinator admin token").fill("admin");
	await page.getByLabel("Release service token").fill("release");
	await page.getByRole("button", { name: "Save and connect" }).click();
	await expect(page.getByText("No size limit")).toBeVisible();
	await expect(page.getByText("Criteria met: pdf.merge.add")).toBeVisible();
	await expect(page.getByRole("heading", { name: "Staging" })).toBeVisible();
	await expect(
		page.getByText(/^The assistant uses test-model, with the key ending in cdef/),
	).toBeVisible();
	await expect(page.getByRole("button", { name: "Review promotion" })).toBeVisible();
	await expect(page.getByLabel("Project ID").locator("option")).toHaveText([
		"Choose a project",
		"pdf-toolkit",
	]);
	await expect(page.getByLabel("Tool ID").locator("option")).toHaveText([
		"Choose a tool",
		"pdf-toolkit",
	]);
	await expectAccessible(page);
});
