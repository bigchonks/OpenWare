import { expect, test } from "vitest";
import { alpha, alphaTiles, openPdf, pageNames, savePdf, texts } from "./support.ts";

test("pdf.reverse.all", async () => {
	const tool = await openPdf();
	await tool.run("document.reverse");
	expect(pageNames(tool)).toEqual(alphaTiles(3, 2, 1));
	expect(texts(await savePdf(tool))).toEqual(alpha(3, 2, 1));
});
