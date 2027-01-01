import { expectAccessible, openTool } from "@openware/e2e";
import { expect, type Page, test } from "@playwright/test";

const appLink = (page: Page, name: string) =>
	page.getByRole("main").getByRole("link", { name, exact: true });

test("the search stays in the address and survives a reload", async ({ page }) => {
	await page.goto("/apps");
	const search = page.getByLabel("Search apps");
	await search.fill("example");
	await expect(page).toHaveURL(/\/apps\?q=example$/);
	await expect(appLink(page, "Example")).toBeVisible();
	await expect(appLink(page, "Slides")).toHaveCount(0);

	await page.reload();
	await expect(page.getByLabel("Search apps")).toHaveValue("example");
	await expect(appLink(page, "Example")).toBeVisible();
	await expect(appLink(page, "Slides")).toHaveCount(0);
});

test("the result count is announced politely", async ({ page }) => {
	await page.goto("/apps?q=example");
	const count = page.getByRole("main").locator('[aria-live="polite"]');
	await expect(count).toHaveText(/^1 app\b/);
	await page.getByLabel("Search apps").fill("no such app anywhere");
	await expect(count).toHaveText(/^No apps\b/);
	await page.getByRole("button", { name: "Show all apps" }).click();
	await expect(page).toHaveURL(/\/apps$/);
	await expect(page.getByLabel("Search apps")).toBeFocused();
});

test("tags filter the apps, and the chosen one stays in the address", async ({ page }) => {
	// The apps of the tests are all of one kind, and a single kind has no filter.
	await page.route("**/releases/current.json", async (route) => {
		const answer = await route.fetch();
		const manifest = await answer.json();
		for (const tool of manifest.release.tools)
			if (tool.id === "example") tool.description = "Record audio.";
		await route.fulfill({ response: answer, json: manifest });
	});
	await page.goto("/apps");
	const chips = page.getByRole("group", { name: "Tags" });
	await expect(chips.getByRole("button")).toHaveText(["All", "Audio", "Office"]);
	await expect(chips.getByRole("button", { name: "All" })).toHaveAttribute("aria-pressed", "true");

	await chips.getByRole("button", { name: "Office" }).click();
	await expect(chips.getByRole("button", { name: "Office" })).toHaveAttribute(
		"aria-pressed",
		"true",
	);
	await expect(chips.getByRole("button", { name: "All" })).toHaveAttribute("aria-pressed", "false");
	await expect(page.getByRole("main").locator('[aria-live="polite"]')).toHaveText(/ in Office$/);
	await expect(appLink(page, "Slides")).toBeVisible();
	await expect(appLink(page, "Example")).toHaveCount(0);
	await expect(page).toHaveURL(/\/apps\?tag=office$/);

	await chips.getByRole("button", { name: "All" }).click();
	await expect(chips.getByRole("button", { name: "All" })).toHaveAttribute("aria-pressed", "true");
	await expect(appLink(page, "Example")).toBeVisible();
	await expect(appLink(page, "Slides")).toBeVisible();
});

test("apps opened in this browser appear under Recently used, newest first", async ({ page }) => {
	await page.goto("/apps");
	await expect(appLink(page, "Example")).toBeVisible();
	await expect(page.getByRole("heading", { name: "Recently used" })).toHaveCount(0);

	await openTool(page, "example");
	await openTool(page, "slides");
	await page.goto("/apps");
	const recent = page.getByRole("region", { name: "Recently used" });
	await expect(recent.getByRole("link")).toHaveText(["Slides", "Example"]);
	await expect(recent.getByRole("link", { name: "Example" })).toHaveAttribute("href", "/t/example");

	await page.getByLabel("Search apps").fill("slide");
	await expect(page.getByRole("heading", { name: "Recently used" })).toHaveCount(0);
});

test("an app's details page describes it and opens it", async ({ page }) => {
	await page.goto("/apps");
	await page.getByRole("link", { name: "Details about Example" }).click();
	await expect(page).toHaveURL(/\/apps\/example$/);
	await expect(page).toHaveTitle("Example · Openware");
	await expect(page.getByRole("heading", { level: 1, name: "Example" })).toBeFocused();
	await expect(page.getByRole("heading", { name: "What it can do" })).toBeVisible();
	await expect(page.getByRole("heading", { name: "Privacy" })).toBeVisible();
	await expect(page.getByRole("term")).toContainText(["Build", "Source commit", "Release date"]);
	await expect(page.getByRole("heading", { name: "What's new" })).toHaveCount(0);

	await page.getByRole("link", { name: "Open Example" }).click();
	await expect(page).toHaveURL(/\/t\/example\?session=[\w-]+$/);
	await expect(page.locator('iframe[data-tool="example"]')).toBeVisible();
	await expect(page).toHaveTitle("Example");
});

test("a browser app's details page shows its version and what is new", async ({ page }) => {
	await page.route("**/releases/current.json", async (route) => {
		const manifest = await (await route.fetch()).json();
		const example = manifest.release.tools.find((tool: { id: string }) => tool.id === "example");
		Object.assign(example, {
			version: "0.3.12",
			changes: [
				{
					version: "0.3.12",
					date: "2026-11-14T12:00:00Z",
					added: ["Inspect several files at once"],
					fixed: [],
				},
				{
					version: "0.3.11",
					date: "2026-11-12T12:00:00Z",
					added: [],
					fixed: ["Theme after a reload"],
				},
			],
		});
		await route.fulfill({ json: manifest });
	});
	await page.goto("/apps/example");
	await expect(page.getByRole("term")).toContainText([
		"Version",
		"Build",
		"Source commit",
		"Release date",
	]);
	await expect(
		page.getByRole("region", { name: "Version", exact: true }).getByRole("definition").first(),
	).toHaveText("0.3.12");
	await expect(page.getByRole("heading", { name: "What it can do" })).toBeVisible();

	const news = page.getByRole("region", { name: "What's new" });
	await expect(news.getByRole("heading", { level: 3, name: "Version 0.3.12" })).toBeVisible();
	await expect(news.getByRole("heading", { level: 4 })).toHaveText(["New"]);
	await expect(news.getByText("Inspect several files at once")).toBeVisible();
	await expect(news.getByText("Theme after a reload")).toBeHidden();
	await news.getByText("Version 0.3.11").click();
	await expect(news.getByText("Theme after a reload")).toBeVisible();
	await expect(news.getByRole("heading", { level: 4 })).toHaveText(["New", "Fixed"]);
	await expect(page.getByRole("link", { name: "Open Example" })).toBeVisible();
});

test("old /tools/<id> addresses are replaced by the app's details page", async ({ page }) => {
	await page.goto("/apps");
	await page.goto("/tools/example");
	await expect(page).toHaveURL(/\/apps\/example$/);
	await expect(page.getByRole("heading", { level: 1, name: "Example" })).toBeVisible();
	await page.goBack();
	await expect(page).toHaveURL(/\/apps$/);
});

test("an app that is not finished has its stage on its icon", async ({ page }) => {
	await page.route("**/releases/progress.json", (route) =>
		route.fulfill({
			json: { projects: { slides: { met: 61, total: 100 }, example: { met: 1, total: 100 } } },
		}),
	);
	await page.goto("/apps");
	const card = (name: string) =>
		page.locator(".app-card").filter({ has: page.getByRole("link", { name, exact: true }) });
	await expect(card("Slides").locator(".app-tile__stage")).toHaveText("Beta");
	await expect(card("Example").locator(".app-tile__stage")).toHaveText("Alpha");
	await expect(card("Press").locator(".app-tile__stage")).toHaveCount(0);
	await expect(card("Slides").getByText("Beta version")).toBeAttached();
	await expectAccessible(page);
});
