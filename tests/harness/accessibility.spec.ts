import { expect, openTool, test } from "@openware/e2e";

const tool = process.env.OPENWARE_TOOL ?? "";

test(`${tool} opens accessibly`, async ({ page }) => {
	test.skip(tool === "", "OPENWARE_TOOL is not set");
	const frame = await openTool(page, tool);
	await expect(frame.locator("body")).toBeVisible();
	// The audit after the test looks at the tool, not at the screen the shell shows while it starts.
	await page.locator(".tool-page__viewport:not([inert])").waitFor();
	await expect(page.locator(".start-overlay")).toHaveCount(0);
});
