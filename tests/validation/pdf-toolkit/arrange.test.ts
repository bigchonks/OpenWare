import { expect, test } from "vitest";
import { alpha, alphaTiles, openPdf, pageNames, savePdf, selectPages, texts } from "./support.ts";

test("pdf.arrange.drag", async () => {
	const tool = await openPdf();
	await tool.run("pages.move", { from: 3, to: 1, side: "before" });
	expect(pageNames(tool)).toEqual(alphaTiles(3, 1, 2));
	expect(texts(await savePdf(tool))).toEqual(alpha(3, 1, 2));
});

test("pdf.arrange.selection", async () => {
	const tool = await openPdf();
	await selectPages(tool, 1, 2);
	await tool.run("pages.move", { from: 1, to: 3, side: "after" });
	expect(pageNames(tool)).toEqual(alphaTiles(3, 1, 2));
	expect(texts(await savePdf(tool))).toEqual(alpha(3, 1, 2));
});

test("pdf.arrange.keyboard", async () => {
	const tool = await openPdf();
	await tool.run("pages.focus", { position: 1 });
	await tool.run("pages.move-later");
	await tool.run("pages.move-later");
	expect(pageNames(tool)).toEqual(alphaTiles(2, 3, 1));
	const { focused } = tool.state();
	expect(focused === null ? null : pageNames(tool)[focused - 1]).toBe("alpha.pdf page 1");
	expect(texts(await savePdf(tool))).toEqual(alpha(2, 3, 1));
});
