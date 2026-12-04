import { expect, test } from "@openware/e2e";
import { addFromMenu, expectPages, openPdf, savePdf, texts } from "./support.ts";

test("pdf.interleave.alternate", async ({ page }) => {
	const tool = await openPdf(page);
	await addFromMenu(page, tool, "Interleave PDF", ["beta.pdf"]);
	await expectPages(tool, [
		"alpha.pdf page 1",
		"beta.pdf page 1",
		"alpha.pdf page 2",
		"beta.pdf page 2",
		"alpha.pdf page 3",
	]);
	expect(texts(await savePdf(page, tool))).toEqual([
		"Alpha page 1",
		"Beta page 1",
		"Alpha page 2",
		"Beta page 2",
		"Alpha page 3",
	]);
});
