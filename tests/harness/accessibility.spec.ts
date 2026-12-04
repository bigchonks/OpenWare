import { expect, openTool, test } from "@openware/e2e";

const tool = process.env.OPENWARE_TOOL ?? "";

test(`${tool} opens accessibly`, async ({ page }) => {
	test.skip(tool === "", "OPENWARE_TOOL is not set");
	const frame = await openTool(page, tool);
	await expect(frame.locator("body")).toBeVisible();
});
