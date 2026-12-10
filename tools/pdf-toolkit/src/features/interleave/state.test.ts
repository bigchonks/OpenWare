import { PDFDocument } from "pdf-lib";
import { expect, it } from "vitest";
import { createSession } from "../../headless.ts";

/** A PDF named `name` with one page per size, so its pages can be told apart after saving. */
async function pdfOf(name: string, widths: number[]) {
	const pdf = await PDFDocument.create();
	for (const width of widths) pdf.addPage([width, 500]);
	return { name, bytes: await pdf.save() };
}

it("alternates the pages starting with the document's, puts leftovers last and names a bad file", async () => {
	const tool = createSession();
	expect(tool.state().disabled).toContain("file.interleave");
	await tool.open([await pdfOf("a.pdf", [100, 200])]);
	await tool.run("file.interleave", { file: await pdfOf("b.pdf", [300, 400, 500]) });
	const names = ["a.pdf page 1", "b.pdf page 1", "a.pdf page 2", "b.pdf page 2", "b.pdf page 3"];
	expect(tool.state().pages.map((page) => page.name)).toEqual(names);
	const saved = await PDFDocument.load((await tool.save()).bytes);
	expect(saved.getPages().map((page) => page.getWidth())).toEqual([100, 300, 200, 400, 500]);
	const broken = { name: "broken.pdf", bytes: Uint8Array.of(1, 2, 3) };
	await expect(tool.run("file.interleave", { file: broken })).rejects.toThrow(/broken\.pdf/);
	expect(tool.state().problem).toContain("broken.pdf");
	expect(tool.state().pages).toHaveLength(5);
});
