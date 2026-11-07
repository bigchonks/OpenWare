import { expect, test } from "@suite/e2e";
import { alpha, chooseFile, openFeature, savedPdf, texts } from "./support.ts";

test("pdf.duplicate.page", async ({ page }) => {
	const panel = await openFeature(page, "Duplicate pages");
	await chooseFile(page, panel, "Choose PDF to duplicate", "alpha.pdf");
	await panel.getByRole("spinbutton", { name: "Page to duplicate", exact: true }).fill("2");
	expect(texts(await savedPdf(page, panel, "Duplicate and save"))).toEqual(alpha(1, 2, 2, 3));
});
