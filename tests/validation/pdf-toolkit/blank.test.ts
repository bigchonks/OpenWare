import { expect, test } from "vitest";
import { openPdf, pageNames, savePdf, texts } from "./support.ts";

test("pdf.blank.insert", async () => {
	const tool = await openPdf();
	await tool.run("pages.select", { position: 1 });
	await tool.run("pages.insert-blank");
	expect(pageNames(tool)).toEqual([
		"alpha.pdf page 1",
		"Blank page 1",
		"alpha.pdf page 2",
		"alpha.pdf page 3",
	]);
	const saved = await savePdf(tool);
	expect(texts(saved)).toEqual(["Alpha page 1", "", "Alpha page 2", "Alpha page 3"]);
	const [first, blank] = saved.pages;
	expect(blank?.marks).toBe(0);
	expect([blank?.width, blank?.height]).toEqual([first?.width, first?.height]);
});
