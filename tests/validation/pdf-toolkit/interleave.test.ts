import { expect, test } from "vitest";
import { fixture, openPdf, pageNames, savePdf, texts } from "./support.ts";

test("pdf.interleave.alternate", async () => {
	const tool = await openPdf();
	await tool.run("file.interleave", { file: fixture("beta.pdf") });
	expect(pageNames(tool)).toEqual([
		"alpha.pdf page 1",
		"beta.pdf page 1",
		"alpha.pdf page 2",
		"beta.pdf page 2",
		"alpha.pdf page 3",
	]);
	expect(texts(await savePdf(tool))).toEqual([
		"Alpha page 1",
		"Beta page 1",
		"Alpha page 2",
		"Beta page 2",
		"Alpha page 3",
	]);
});
