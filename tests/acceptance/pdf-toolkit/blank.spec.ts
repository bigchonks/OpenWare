import { expect, test } from "@openware/e2e";
import { button, expectPages, openPdf, pageTile, savePdf, texts } from "./support.ts";

test("pdf.blank.insert", async ({ page }) => {
	const tool = await openPdf(page);
	await pageTile(tool, "alpha.pdf page 1").click();
	await button(tool, "Insert blank page").click();
	await expectPages(tool, [
		"alpha.pdf page 1",
		"Blank page 1",
		"alpha.pdf page 2",
		"alpha.pdf page 3",
	]);
	const saved = await savePdf(page, tool);
	expect(texts(saved)).toEqual(["Alpha page 1", "", "Alpha page 2", "Alpha page 3"]);
	const [first, blank] = saved.pages;
	expect(blank?.marks).toBe(0);
	expect([blank?.width, blank?.height]).toEqual([first?.width, first?.height]);
});
