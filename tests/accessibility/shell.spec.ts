import { expect, test } from "@playwright/test";
import { expectAccessible, openTool } from "@suite/e2e";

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
