import { expect, fixtureFile, openTool, test } from "@openware/e2e";
import type { Page } from "@playwright/test";

async function openAlpha(page: Page) {
	const tool = await openTool(page, "pdf-toolkit");
	const chooser = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "Open PDF" }).click();
	await (await chooser).setFiles(fixtureFile("pdf-toolkit", "alpha.pdf"));
	const options = tool.getByRole("listbox", { name: "Pages" }).getByRole("option");
	await expect(options).toHaveCount(3);
	return { tool, options };
}

test("drops a dragged page before the page under its left half", async ({ page }) => {
	const { tool, options } = await openAlpha(page);
	const target = tool.getByRole("option", { name: "alpha.pdf page 1" });
	const box = await target.boundingBox();
	if (box === null) throw new Error("the target page is not visible");
	await tool
		.getByRole("option", { name: "alpha.pdf page 3" })
		.dragTo(target, { targetPosition: { x: box.width * 0.15, y: box.height / 2 } });
	await expect(options.first()).toHaveAccessibleName("alpha.pdf page 3");
	await expect(options.last()).toHaveAccessibleName("alpha.pdf page 2");
});

test("moves the focused page with Alt and an arrow key, keeping the focus", async ({ page }) => {
	const { tool, options } = await openAlpha(page);
	const first = tool.getByRole("option", { name: "alpha.pdf page 1" });
	await first.focus();
	await page.keyboard.press("Alt+ArrowRight");
	await expect(options.nth(1)).toHaveAccessibleName("alpha.pdf page 1");
	await expect(first).toBeFocused();
});
