import { expect, test } from "@openware/e2e";
import { alpha, alphaTiles, choose, expectPages, openPdf, savePdf, texts } from "./support.ts";

test("pdf.reverse.all", async ({ page }) => {
	const tool = await openPdf(page);
	await choose(tool, "Document", "Reverse page order");
	await expectPages(tool, alphaTiles(3, 2, 1));
	expect(texts(await savePdf(page, tool))).toEqual(alpha(3, 2, 1));
});
