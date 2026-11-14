import { expect, test } from "vitest";
import { alpha, openPdf, pageNames, savePdf, texts } from "./support.ts";

test("pdf.duplicate.selected", async () => {
	const tool = await openPdf();
	await tool.run("pages.select", { position: 2 });
	await tool.run("pages.duplicate");
	expect(pageNames(tool)).toEqual([
		"alpha.pdf page 1",
		"alpha.pdf page 2",
		"alpha.pdf page 2 copy",
		"alpha.pdf page 3",
	]);
	expect(texts(await savePdf(tool))).toEqual(alpha(1, 2, 2, 3));
});
