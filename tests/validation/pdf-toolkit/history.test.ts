import { expect, test } from "vitest";
import { alpha, alphaTiles, openPdf, type Pdf, pageNames, savePdf, texts } from "./support.ts";

async function deletePage(tool: Pdf, position: number): Promise<void> {
	await tool.run("pages.select", { position });
	await tool.run("pages.delete");
	expect(tool.state().pages).toHaveLength(2);
}

test("pdf.history.undo", async () => {
	const tool = await openPdf();
	await deletePage(tool, 2);
	await tool.run("history.undo");
	expect(pageNames(tool)).toEqual(alphaTiles(1, 2, 3));
	expect(texts(await savePdf(tool))).toEqual(alpha(1, 2, 3));
});

test("pdf.history.redo", async () => {
	const tool = await openPdf();
	await deletePage(tool, 2);
	await tool.run("history.undo");
	await tool.run("history.redo");
	expect(texts(await savePdf(tool))).toEqual(alpha(1, 3));
});

test("pdf.history.keyboard", async () => {
	const tool = await openPdf();
	await deletePage(tool, 1);
	await tool.run("history.undo");
	expect(pageNames(tool)).toEqual(alphaTiles(1, 2, 3));
});
