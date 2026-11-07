import { expect, test } from "@suite/e2e";
import { chooseFile, openFeature, savedPdf, shownSize } from "./support.ts";

test("pdf.images.png", async ({ page }) => {
	const panel = await openFeature(page, "Images to PDF");
	await chooseFile(page, panel, "Add images", "photo.png");
	const saved = await savedPdf(page, panel, "Convert to PDF");
	const ratios = saved.pages.map(shownSize).map(({ width, height }) => width / height);
	expect(ratios).toHaveLength(1);
	expect(ratios[0]).toBeCloseTo(4 / 3, 2);
});
