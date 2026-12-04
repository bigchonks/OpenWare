import { expect, test } from "@openware/e2e";
import {
	alpha,
	alphaTiles,
	button,
	expectPages,
	openPdf,
	pageTile,
	savePdf,
	type Tool,
	texts,
} from "./support.ts";

async function deletePage(tool: Tool, name: string): Promise<void> {
	await pageTile(tool, name).click();
	await button(tool, "Delete pages").click();
	await expect(pageTile(tool, name)).toHaveCount(0);
}

test("pdf.history.undo", async ({ page }) => {
	const tool = await openPdf(page);
	await deletePage(tool, "alpha.pdf page 2");
	await button(tool, "Undo").click();
	await expectPages(tool, alphaTiles(1, 2, 3));
	expect(texts(await savePdf(page, tool))).toEqual(alpha(1, 2, 3));
});

test("pdf.history.redo", async ({ page }) => {
	const tool = await openPdf(page);
	await deletePage(tool, "alpha.pdf page 2");
	await button(tool, "Undo").click();
	await expectPages(tool, alphaTiles(1, 2, 3));
	await button(tool, "Redo").click();
	await expectPages(tool, alphaTiles(1, 3));
	expect(texts(await savePdf(page, tool))).toEqual(alpha(1, 3));
});

test("pdf.history.keyboard", async ({ page }) => {
	const tool = await openPdf(page);
	await deletePage(tool, "alpha.pdf page 1");
	await pageTile(tool, "alpha.pdf page 2").click();
	await page.keyboard.press("ControlOrMeta+z");
	await expectPages(tool, alphaTiles(1, 2, 3));
});
