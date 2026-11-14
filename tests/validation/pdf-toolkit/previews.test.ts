import { expect, test } from "vitest";
import { emptyToolkit, fixture, openPdf, type Pdf } from "./support.ts";

function picture(tool: Pdf, position: number): { width: number; height: number } {
	const page = tool.state().pages[position - 1];
	if (page === undefined) throw new Error(`There is no page at position ${position}`);
	return page.picture;
}

test("pdf.previews.pages", async () => {
	const tool = await emptyToolkit();
	await tool.open([fixture("alpha.pdf")]);
	expect(tool.state().pages).toHaveLength(3);
	for (const position of [1, 2, 3]) {
		const { width, height } = picture(tool, position);
		expect(width, `page ${position}'s picture width`).toBeGreaterThanOrEqual(120);
		expect(height, `page ${position}'s picture is a portrait page`).toBeGreaterThan(width);
	}
});

test("pdf.previews.rotate", async () => {
	const tool = await openPdf();
	await tool.run("pages.select", { position: 1 });
	await tool.run("pages.rotate-right");
	expect(tool.state().pages[0]?.rotation).toBe(90);
	const { width, height } = picture(tool, 1);
	expect(width, "page 1's picture is turned").toBeGreaterThan(height);
});

test("pdf.previews.size", async () => {
	const tool = await openPdf();
	const before = picture(tool, 1).width;
	await tool.run("previews.size", { size: tool.state().thumbnailSize.max });
	expect(picture(tool, 1).width).toBeGreaterThan(before);
});
