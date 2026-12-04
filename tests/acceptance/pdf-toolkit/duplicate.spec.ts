import { expect, test } from "@openware/e2e";
import { alpha, button, expectPages, openPdf, pageTile, savePdf, texts } from "./support.ts";

test("pdf.duplicate.selected", async ({ page }) => {
	const tool = await openPdf(page);
	await pageTile(tool, "alpha.pdf page 2").click();
	await button(tool, "Duplicate pages").click();
	await expectPages(tool, [
		"alpha.pdf page 1",
		"alpha.pdf page 2",
		"alpha.pdf page 2 copy",
		"alpha.pdf page 3",
	]);
	expect(texts(await savePdf(page, tool))).toEqual(alpha(1, 2, 2, 3));
});
