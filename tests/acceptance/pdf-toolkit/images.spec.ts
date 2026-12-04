import { expect, test } from "@openware/e2e";
import { addFromMenu, expectPages, openToolkit, savePdf, shownSize } from "./support.ts";

test("pdf.images.png", async ({ page }) => {
	const tool = await openToolkit(page);
	await addFromMenu(page, tool, "Add images", ["photo.png"]);
	await expectPages(tool, ["photo.png page 1"]);
	const saved = await savePdf(page, tool);
	const ratios = saved.pages.map(shownSize).map(({ width, height }) => width / height);
	expect(ratios).toHaveLength(1);
	expect(ratios[0]).toBeCloseTo(4 / 3, 2);
});
