import { expect, test } from "@suite/e2e";
import { alpha, chooseFile, openFeature, savedPdf, texts } from "./support.ts";

test("pdf.reverse.all", async ({ page }) => {
	const panel = await openFeature(page, "Reverse page order");
	await chooseFile(page, panel, "Choose PDF to reverse", "alpha.pdf");
	const saved = await savedPdf(page, panel, "Reverse alpha.pdf and save");
	expect(texts(saved)).toEqual(alpha(3, 2, 1));
});
