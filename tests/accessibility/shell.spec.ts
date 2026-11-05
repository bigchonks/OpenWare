import { expect, test } from "@playwright/test";
import { expectAccessible, openTool, testFile } from "@suite/e2e";

for (const theme of ["light", "dark"] as const) {
	test.describe(`${theme} theme`, () => {
		test.use({ colorScheme: theme });

		test("the tool list is accessible", async ({ page }) => {
			await page.goto("/");
			await expect(page.getByRole("heading", { name: "Tools" })).toBeVisible();
			await expectAccessible(page);
		});

		test("a hosted tool is accessible", async ({ page }) => {
			const tool = await openTool(page, "example");
			await expect(tool.getByRole("heading", { name: "Example" })).toBeVisible();
			await expectAccessible(page);
		});

		test("shell dialogs and notifications are accessible", async ({ page }) => {
			const tool = await openTool(page, "example");
			await tool.getByRole("button", { name: "Queue render" }).click();
			await expect(page.getByRole("status")).toBeVisible();
			await tool.getByRole("button", { name: "Open from cloud" }).click();
			await expect(page.getByRole("dialog", { name: "Open from cloud" })).toBeVisible();
			await expectAccessible(page);
		});
	});
}

const PAGES: [path: string, heading: string][] = [
	["/tools/example", "Example"],
	["/files", "Files"],
	["/settings", "Settings"],
];

for (const [path, heading] of PAGES) {
	test(`the ${heading} page is accessible`, async ({ page }) => {
		await page.goto(path);
		await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
		await expectAccessible(page);
	});
}

test("stored files can be browsed and deleted", async ({ page }) => {
	const tool = await openTool(page, "example");
	const chooser = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "Open files" }).click();
	await (await chooser).setFiles(testFile("wiki.txt", "Wikipedia", "text/plain"));
	await expect(page.getByRole("status").filter({ hasText: "Inspected 1 file" })).toBeVisible();

	await page.getByRole("link", { name: "Files" }).click();
	await expect(page.getByRole("heading", { name: "Example" })).toBeVisible();
	await expectAccessible(page);
	await page.getByRole("button", { name: /^Delete/ }).click();
	await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
	await expect(page.getByText("No tool has stored any files.")).toBeVisible();
});

test("the skip link moves focus to the content", async ({ page }) => {
	await page.goto("/");
	await page.keyboard.press("Tab");
	await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
});

test("a missing page says so", async ({ page }) => {
	await page.goto("/nowhere");
	await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
	await expectAccessible(page);
});
