import { expect, test } from "@suite/e2e";
import { chooseFile, openFeature, savedPdf, texts } from "./support.ts";

test("pdf.interleave.alternate", async ({ page }) => {
	const panel = await openFeature(page, "Interleave PDFs");
	await chooseFile(page, panel, "Choose first PDF", "alpha.pdf");
	await chooseFile(page, panel, "Choose second PDF", "beta.pdf");
	expect(texts(await savedPdf(page, panel, "Interleave and save"))).toEqual([
		"Alpha page 1",
		"Beta page 1",
		"Alpha page 2",
		"Beta page 2",
		"Alpha page 3",
	]);
});
