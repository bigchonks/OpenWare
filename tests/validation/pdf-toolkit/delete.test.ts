import { expect, test } from "vitest";
import { alpha, alphaTiles, openPdf, pageNames, savePdf, selectPages, texts } from "./support.ts";

test("pdf.delete.selected", async () => {
	const tool = await openPdf();
	await tool.run("pages.select", { position: 2 });
	await tool.run("pages.delete");
	expect(pageNames(tool)).toEqual(alphaTiles(1, 3));
	expect(texts(await savePdf(tool))).toEqual(alpha(1, 3));
});

test("pdf.delete.keyboard", async () => {
	const tool = await openPdf();
	await selectPages(tool, 1, 3);
	await tool.run("pages.delete");
	expect(texts(await savePdf(tool))).toEqual(alpha(2));
});
