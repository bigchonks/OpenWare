import { expect, test } from "vitest";
import { openPdf, problemAfter, savePdf, texts } from "./support.ts";

test("pdf.watermark.text", async () => {
	const tool = await openPdf();
	await tool.run("document.watermark", { text: "DRAFT" });
	const pages = texts(await savePdf(tool));
	expect(pages).toHaveLength(3);
	for (const [index, text] of pages.entries()) {
		expect(text).toContain("DRAFT");
		expect(text).toContain(`Alpha page ${index + 1}`);
	}
});

test("pdf.watermark.empty", async () => {
	const tool = await openPdf();
	const problem = await problemAfter(tool, () => tool.run("document.watermark", { text: "" }));
	expect(problem).toMatch(/text/i);
	await tool.run("document.watermark", { text: "DRAFT" });
	const pages = texts(await savePdf(tool));
	expect(pages).toHaveLength(3);
	expect(pages.filter((text) => !text.includes("DRAFT"))).toEqual([]);
});
