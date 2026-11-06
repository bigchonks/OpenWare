import { expect, type Page, test } from "@playwright/test";
import { openTool } from "@suite/e2e";

const appLink = (page: Page, name: string) =>
	page.getByRole("main").getByRole("link", { name, exact: true });

test("the search stays in the address and survives a reload", async ({ page }) => {
	await page.goto("/apps");
	const search = page.getByLabel("Search apps");
	await search.fill("example");
	await expect(page).toHaveURL(/\/apps\?q=example$/);
	await expect(appLink(page, "Example")).toBeVisible();
	await expect(appLink(page, "PDF toolkit")).toHaveCount(0);

	await page.reload();
	await expect(page.getByLabel("Search apps")).toHaveValue("example");
	await expect(appLink(page, "Example")).toBeVisible();
	await expect(appLink(page, "PDF toolkit")).toHaveCount(0);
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

test("category chips filter the apps by project", async ({ page }) => {
	await page.goto("/apps");
	const chips = page.getByRole("group", { name: "Category" });
	await expect(chips.getByRole("button").first()).toHaveText("All");
	await expect(chips.getByRole("button", { name: "All" })).toHaveAttribute("aria-pressed", "true");

	await chips.getByRole("button", { name: "PDF toolkit" }).click();
	await expect(chips.getByRole("button", { name: "PDF toolkit" })).toHaveAttribute(
		"aria-pressed",
		"true",
	);
	await expect(chips.getByRole("button", { name: "All" })).toHaveAttribute("aria-pressed", "false");
	await expect(page.getByRole("main").locator('[aria-live="polite"]')).toHaveText(/^1 app\b/);
	await expect(appLink(page, "PDF toolkit")).toBeVisible();
	await expect(appLink(page, "Example")).toHaveCount(0);

	await chips.getByRole("button", { name: "All" }).click();
	await expect(chips.getByRole("button", { name: "All" })).toHaveAttribute("aria-pressed", "true");
	await expect(appLink(page, "Example")).toBeVisible();
	await expect(appLink(page, "PDF toolkit")).toBeVisible();
});

test("apps opened in this browser appear under Recently used, newest first", async ({ page }) => {
	await page.goto("/apps");
	await expect(appLink(page, "Example")).toBeVisible();
	await expect(page.getByRole("heading", { name: "Recently used" })).toHaveCount(0);

	await openTool(page, "example");
	await openTool(page, "pdf-toolkit");
	await page.goto("/apps");
	const recent = page.getByRole("region", { name: "Recently used" });
	await expect(recent.getByRole("link")).toHaveText(["PDF toolkit", "Example"]);
	await expect(recent.getByRole("link", { name: "Example" })).toHaveAttribute("href", "/t/example");

	await page.getByLabel("Search apps").fill("pdf");
	await expect(page.getByRole("heading", { name: "Recently used" })).toHaveCount(0);
});

test("an app's details page describes it and opens it", async ({ page }) => {
	await page.goto("/apps");
	await page.getByRole("link", { name: "Details about Example" }).click();
	await expect(page).toHaveURL(/\/apps\/example$/);
	await expect(page).toHaveTitle("Example · Suite");
	await expect(page.getByRole("heading", { level: 1, name: "Example" })).toBeFocused();
	await expect(page.getByRole("heading", { name: "What it can do" })).toBeVisible();
	await expect(page.getByRole("heading", { name: "Privacy" })).toBeVisible();
	await expect(page.getByRole("term")).toContainText(["Build", "Source commit", "Release date"]);

	await page.getByRole("link", { name: "Open Example" }).click();
	await expect(page).toHaveURL(/\/t\/example$/);
	await expect(page.locator('iframe[data-tool="example"]')).toBeVisible();
	await expect(page).toHaveTitle("Example");
});

test("old /tools/<id> addresses are replaced by the app's details page", async ({ page }) => {
	await page.goto("/apps");
	await page.goto("/tools/example");
	await expect(page).toHaveURL(/\/apps\/example$/);
	await expect(page.getByRole("heading", { level: 1, name: "Example" })).toBeVisible();
	await page.goBack();
	await expect(page).toHaveURL(/\/apps$/);
});
