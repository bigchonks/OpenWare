import { expect, test } from "@openware/e2e";
import {
	alpha,
	alphaTiles,
	button,
	expectPages,
	openPdf,
	pageTile,
	savePdf,
	selectPages,
	texts,
} from "./support.ts";

test("pdf.delete.selected", async ({ page }) => {
	const tool = await openPdf(page);
	await pageTile(tool, "alpha.pdf page 2").click();
	await button(tool, "Delete pages").click();
	await expectPages(tool, alphaTiles(1, 3));
	expect(texts(await savePdf(page, tool))).toEqual(alpha(1, 3));
});

test("pdf.delete.keyboard", async ({ page }) => {
	const tool = await openPdf(page);
	await selectPages(tool, alphaTiles(1, 3));
	await page.keyboard.press("Delete");
	await expectPages(tool, alphaTiles(2));
	expect(texts(await savePdf(page, tool))).toEqual(alpha(2));
});
