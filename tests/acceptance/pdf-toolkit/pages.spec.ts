import { expect, test } from "@suite/e2e";
import { alpha, button, chooseFile, openFeature, savedPdf, texts } from "./support.ts";

const REGION = "Edit pages";

test("pdf.pages.delete", async ({ page }) => {
	const panel = await openFeature(page, REGION);
	await chooseFile(page, panel, "Choose PDF to edit", "alpha.pdf");
	await button(panel, "Delete page 2").click();
	expect(texts(await savedPdf(page, panel, "Save pages"))).toEqual(alpha(1, 3));
});

test("pdf.pages.move", async ({ page }) => {
	const panel = await openFeature(page, REGION);
	await chooseFile(page, panel, "Choose PDF to edit", "alpha.pdf");
	await button(panel, "Move page 3 up").click();
	await button(panel, "Move page 3 up").click();
	expect(texts(await savedPdf(page, panel, "Save pages"))).toEqual(alpha(3, 1, 2));
});
