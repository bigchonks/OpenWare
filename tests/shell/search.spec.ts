import { expect, type Page, test } from "@playwright/test";

const appLink = (page: Page, name: string) =>
	page.getByRole("main").getByRole("link", { name, exact: true });

test("the catalog finds apps by a well-known program for the same work", async ({ page }) => {
	await page.goto("/apps");
	await expect(appLink(page, "Slides")).toBeVisible();
	await expect(page.getByText(/Alternative to|Keynote/)).toHaveCount(0);
	await page.getByLabel("Search apps").fill("keynote");
	await expect(appLink(page, "Slides")).toBeVisible();
	await expect(appLink(page, "Example")).toHaveCount(0);
	await expect(page.getByRole("main").locator('[aria-live="polite"]')).toHaveText(
		/^\d+ apps? related to “keynote”$/,
	);
	await expect(page.getByText(/Similar to|Apple/)).toHaveCount(0);
});

test("the catalog forgives a typing mistake and words around a name", async ({ page }) => {
	await page.goto("/apps?q=free+alternative+to+keynoet");
	await expect(appLink(page, "Slides")).toBeVisible();
	await page.getByLabel("Search apps").fill("exmaple");
	await expect(appLink(page, "Example")).toBeVisible();
	await expect(appLink(page, "Slides")).toHaveCount(0);
});

test("the slash key moves focus to the catalog's search", async ({ page }) => {
	await page.goto("/apps");
	await expect(appLink(page, "Example")).toBeVisible();
	await page.keyboard.press("/");
	const search = page.getByLabel("Search apps");
	await expect(search).toBeFocused();
	await page.keyboard.type("a/b");
	await expect(search).toHaveValue("a/b");
});

test("quick search lists similar apps and opens the catalog's results", async ({ page }) => {
	await page.goto("/");
	await page.keyboard.press("Control+k");
	const dialog = page.getByRole("dialog", { name: "Search Openware" });
	await dialog.getByRole("combobox", { name: "Search Openware" }).fill("keynote");
	await expect(dialog.getByRole("option", { name: /Slides/ })).toBeVisible();
	await expect(dialog.getByText(/Similar to|Apple/)).toHaveCount(0);
	await dialog.getByRole("option", { name: "Search the catalog for “keynote”" }).click();
	await expect(page).toHaveURL(/\/apps\?q=keynote$/);
	await expect(appLink(page, "Slides")).toBeVisible();
});

test("quick search opens from the keyboard and opens the chosen app", async ({ page }) => {
	await page.goto("/files");
	await expect(page.getByRole("heading", { level: 1, name: "Files" })).toBeVisible();
	await page.keyboard.press("Control+k");
	const dialog = page.getByRole("dialog", { name: "Search Openware" });
	const search = dialog.getByRole("combobox", { name: "Search Openware" });
	await expect(search).toBeFocused();
	await expect(dialog.getByRole("option", { name: "Settings" })).toBeVisible();

	await search.fill("keynote");
	const first = dialog.getByRole("option").first();
	await expect(first).toContainText("Slides");
	await expect(first).toHaveAttribute("aria-selected", "true");
	await page.keyboard.press("Enter");
	await expect(page).toHaveURL(/\/t\/slides\?session=[\w-]+$/);
	await expect(dialog).toBeHidden();
});

test("quick search opens from the sidebar, moves with the arrow keys and closes", async ({
	page,
}) => {
	await page.goto("/apps");
	const button = page
		.getByRole("complementary", { name: "Sidebar" })
		.getByRole("button", { name: "Search" });
	await button.click();
	const dialog = page.getByRole("dialog", { name: "Search Openware" });
	const search = dialog.getByRole("combobox");
	await search.fill("settings");
	await expect(dialog.getByRole("option").first()).toHaveText(/Settings/);
	await page.keyboard.press("ArrowDown");
	await expect(dialog.getByRole("option").nth(1)).toHaveAttribute("aria-selected", "true");
	await page.keyboard.press("ArrowUp");
	await page.keyboard.press("Enter");
	await expect(page).toHaveURL(/\/settings$/);

	await page.keyboard.press("Control+k");
	await expect(dialog).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(dialog).toBeHidden();
});

test("quick search opens from an app's workspace", async ({ page }) => {
	await page.goto("/t/example");
	await expect(page.getByRole("banner").getByRole("heading", { level: 1 })).toBeVisible();
	await page.keyboard.press("Control+k");
	const dialog = page.getByRole("dialog", { name: "Search Openware" });
	await dialog.getByRole("option", { name: "All apps" }).click();
	await expect(page).toHaveURL(/\/apps$/);
});
