import { expect, openTool, test } from "@suite/e2e";

const tool = process.env.SUITE_TOOL ?? "";

test(`${tool} opens accessibly`, async ({ page }) => {
	test.skip(tool === "", "SUITE_TOOL is not set");
	const frame = await openTool(page, tool);
	await expect(frame.locator("body")).toBeVisible();
});
