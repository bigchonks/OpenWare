import { expect, test } from "vitest";
import {
	emptyToolkit,
	makeDocument,
	numbers,
	openDocument,
	openPdf,
	type Pdf,
	random,
} from "./support.ts";

/** A US Letter page, as alpha.pdf has: the size a picture's least width is for. */
const LETTER: [number, number] = [612, 792];

function picture(tool: Pdf, position: number): { width: number; height: number } {
	const page = tool.state().pages[position - 1];
	if (page === undefined) throw new Error(`There is no page at position ${position}`);
	return page.picture;
}

test("pdf.previews.pages", async () => {
	const document = makeDocument(random("pdf.previews.pages"), { size: LETTER });
	const tool = await emptyToolkit();
	await tool.open([document.file]);
	expect(tool.state().pages).toHaveLength(document.pages);
	for (const position of numbers(document.pages)) {
		const { width, height } = picture(tool, position);
		expect(width, `page ${position}'s picture width`).toBeGreaterThanOrEqual(120);
		expect(height, `page ${position}'s picture is a portrait page`).toBeGreaterThan(width);
	}
});

test("pdf.previews.rotate", async () => {
	const values = random("pdf.previews.rotate");
	const document = makeDocument(values, { size: LETTER });
	const turned = values.int(1, document.pages);
	const tool = await openDocument(document);
	await tool.run("pages.select", { position: turned });
	await tool.run("pages.rotate-right");
	expect(tool.state().pages[turned - 1]?.rotation).toBe(90);
	const { width, height } = picture(tool, turned);
	expect(width, `page ${turned}'s picture is turned`).toBeGreaterThan(height);
	await tool.run("pages.select", { position: turned });
	await tool.run("pages.rotate-right");
	const upsideDown = picture(tool, turned);
	expect(upsideDown.height, "the picture upside down is portrait").toBeGreaterThan(
		upsideDown.width,
	);
});

test("pdf.previews.size", async () => {
	const tool = await openPdf();
	const before = picture(tool, 1).width;
	const { min, max } = tool.state().thumbnailSize;
	await tool.run("previews.size", { size: max });
	const largest = picture(tool, 1).width;
	expect(largest).toBeGreaterThan(before);
	// Whether a size the slider does not allow is refused or limited, the pictures stay within its range.
	await tool.run("previews.size", { size: 2 * max }).catch(() => undefined);
	expect(tool.state().thumbnailSize.value).toBeLessThanOrEqual(max);
	expect(picture(tool, 1).width).toBeLessThanOrEqual(largest);
	await tool.run("previews.size", { size: min / 2 }).catch(() => undefined);
	expect(tool.state().thumbnailSize.value).toBeGreaterThanOrEqual(min);
});
