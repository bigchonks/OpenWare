import { expect, openTool, test } from "@suite/e2e";

const tool = process.env.SUITE_TOOL ?? "";

for (const theme of ["light", "dark"] as const) {
	test(`${tool} opens accessibly in the ${theme} theme`, async ({ page }) => {
		test.skip(tool === "", "SUITE_TOOL is not set");
		await page.emulateMedia({ colorScheme: theme });
		await page.addInitScript((choice) => {
			if (window.top === window) localStorage.setItem("suite.theme", choice);
		}, theme);
		const frame = await openTool(page, tool);
		await expect(frame.locator("body")).toBeVisible();
	});
}
