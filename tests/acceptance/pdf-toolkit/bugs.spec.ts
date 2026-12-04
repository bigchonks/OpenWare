import { expect, test } from "@openware/e2e";
import { button, openPdf, pageTile } from "./support.ts";

const ICON_ACTIONS = [
	"Undo",
	"Redo",
	"Rotate left",
	"Rotate right",
	"Delete pages",
	"Duplicate pages",
	"Insert blank page",
];

test("pdf.workspace.bug-text-buttons", async ({ page }) => {
	const tool = await openPdf(page);
	await pageTile(tool, "alpha.pdf page 1").click();
	await button(tool, "Rotate right").click();
	await button(tool, "Rotate right").click();
	await button(tool, "Undo").click();
	await pageTile(tool, "alpha.pdf page 1").click();
	for (const name of ICON_ACTIONS) {
		const control = button(tool, name);
		await expect(control).toBeEnabled();
		await expect(control.locator("svg, img").first(), `${name} shows an icon`).toBeVisible();
		const box = await control.boundingBox();
		expect(box, `${name} is on screen`).not.toBeNull();
		if (box !== null) {
			expect(box.width / box.height, `${name} is square, with no text`).toBeLessThan(1.3);
		}
		await control.hover();
		await expect(tool.getByRole("tooltip").filter({ hasText: name })).toBeVisible();
	}
	await page.mouse.move(0, 0);
	await button(tool, "Undo").focus();
	await expect(tool.getByRole("tooltip").filter({ hasText: "Undo" })).toBeVisible();
});
