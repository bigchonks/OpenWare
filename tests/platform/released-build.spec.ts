import { expect, test } from "@playwright/test";

const tool = process.env.OPENWARE_EXPECT_TOOL ?? "";
const build = process.env.OPENWARE_EXPECT_BUILD ?? "";

test("the shell loads the released build of a tool", async ({ page }) => {
	test.skip(tool === "", "Run by subnet/e2e/test_platform.py with the build it expects");
	await page.goto(`/t/${tool}`);
	await expect(page.locator(`iframe[data-tool="${tool}"]`)).toHaveAttribute("data-build", build);
	const frame = page.frameLocator(`iframe[data-tool="${tool}"]`);
	await expect(frame.locator("#root > *").first()).toBeVisible();
});
