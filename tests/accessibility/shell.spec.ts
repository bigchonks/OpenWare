import { addCloudFile, expectAccessible, openTool, signIn, testFile } from "@openware/e2e";
import { expect, test } from "@playwright/test";

test("Home is accessible", async ({ page }) => {
	await page.goto("/");
	await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
	await expect(page.getByRole("heading", { level: 2, name: "Apps", exact: true })).toBeVisible();
	await expectAccessible(page);
});

test("the app catalog is accessible", async ({ page }) => {
	await page.goto("/apps");
	await expect(page.getByRole("heading", { level: 1, name: "Apps" })).toBeVisible();
	await expectAccessible(page);
});

test("an app's details page is accessible", async ({ page }) => {
	await page.goto("/apps/example");
	await expect(page.getByRole("heading", { level: 1, name: "Example" })).toBeVisible();
	await expect(page.getByRole("heading", { name: "What it can do" })).toBeVisible();
	await expectAccessible(page);
});

test("the catalog's search results are accessible", async ({ page }) => {
	await page.goto("/apps?q=acrobat");
	await expect(page.getByText(/^\d+ apps? related to “acrobat”$/)).toBeVisible();
	await expectAccessible(page);
});

test("quick search's results are accessible", async ({ page }) => {
	await page.goto("/");
	await page.keyboard.press("Control+k");
	await page.getByRole("combobox", { name: "Search Openware" }).fill("pdf");
	await expect(page.getByRole("listbox", { name: "Results" })).toBeVisible();
	await expectAccessible(page);
});

test("quick search is accessible", async ({ page }) => {
	await page.goto("/apps");
	await page
		.getByRole("complementary", { name: "Sidebar" })
		.getByRole("button", { name: "Search" })
		.click();
	await expect(page.getByRole("dialog", { name: "Search Openware" })).toBeVisible();
	await expectAccessible(page);
	await page.getByRole("combobox", { name: "Search Openware" }).fill("no such thing");
	await expect(page.getByText("No apps match.")).toBeVisible();
	await expectAccessible(page);
});

test("a hosted tool is accessible", async ({ page }) => {
	const tool = await openTool(page, "example");
	await expect(tool.getByRole("heading", { name: "Example" })).toBeVisible();
	await expectAccessible(page);
});

test("shell dialogs and notifications are accessible", async ({ page }) => {
	await signIn(page);
	await addCloudFile(page, testFile("notes.txt", "Notes", "text/plain"));
	const tool = await openTool(page, "example");
	await tool.getByRole("button", { name: "Queue render" }).click();
	await expect(page.getByRole("status")).toBeVisible();
	await tool.getByRole("button", { name: "Open from cloud" }).click();
	const picker = page.getByRole("dialog", { name: "Open from cloud" });
	await expect(picker.getByRole("button", { name: "notes.txt" })).toBeVisible();
	await expectAccessible(page);
});

const PAGES: [path: string, heading: string][] = [
	["/files", "Files"],
	["/about", "Free apps that keep getting better"],
	["/settings", "Settings"],
	["/account", "Account"],
];

for (const [path, heading] of PAGES) {
	test(`the page at ${path} is accessible`, async ({ page }) => {
		await page.goto(path);
		await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
		await expectAccessible(page);
	});
}

test("lists of documents, cloud files and working files are accessible", async ({ page }) => {
	await signIn(page);
	await addCloudFile(page, testFile("notes.txt", "Notes", "text/plain"));
	const tool = await openTool(page, "example");
	const chooser = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "Open files" }).click();
	await (await chooser).setFiles(testFile("wiki.txt", "Wikipedia", "text/plain"));
	await expect(page.getByRole("banner").getByText("Saved", { exact: true })).toBeVisible();

	await page.goto("/files");
	await expect(page.getByRole("main").getByRole("link", { name: /^wiki\.txt/ })).toBeVisible();
	await expect(page.getByRole("button", { name: "Delete notes.txt" })).toBeVisible();
	await expectAccessible(page);
	await page.goto("/settings");
	await page.getByText("Show the files").click();
	await expect(page.getByRole("heading", { name: "Example" })).toBeVisible();
	await expectAccessible(page);
});

test("the skip link moves focus to the content", async ({ page }) => {
	await page.goto("/apps");
	await expect(page.getByRole("heading", { level: 1, name: "Apps" })).toBeVisible();
	await page.keyboard.press("Tab");
	await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
});

test("a missing page says so", async ({ page }) => {
	await page.goto("/nowhere");
	await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
	await expectAccessible(page);
});

test("closing a dialog the app opened returns focus to the app", async ({ page }) => {
	const tool = await openTool(page, "example");
	const chooser = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "Open files" }).click();
	await (await chooser).setFiles(testFile("wiki.txt", "Wikipedia", "text/plain"));
	await expect(tool.getByRole("cell", { name: "wiki.txt" })).toBeVisible();
	await tool.getByRole("button", { name: "Clear" }).focus();
	await page.keyboard.press("Enter");
	await expect(page.getByRole("dialog", { name: "Clear history?" })).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(page.getByRole("dialog")).toBeHidden();
	await expect(page.locator('iframe[data-tool="example"]')).toBeFocused();
});

test("dismissing a notification from the keyboard keeps focus in the workspace", async ({
	page,
}) => {
	const tool = await openTool(page, "example");
	await tool.getByRole("button", { name: "Queue render" }).click();
	await page.getByRole("status").getByRole("button", { name: "Dismiss" }).focus();
	await page.keyboard.press("Enter");
	await expect(page.getByRole("status")).toHaveCount(0);
	// The app's frame, or the main region around it where a browser keeps focus out of the frame.
	const inWorkspace = () =>
		page.evaluate(() => document.activeElement?.closest("#content") != null);
	await expect.poll(inWorkspace).toBe(true);
});
