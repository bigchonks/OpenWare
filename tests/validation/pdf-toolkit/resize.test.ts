import { expect, test } from "vitest";
import {
	linesOf,
	makeDocument,
	numbers,
	openDocument,
	random,
	savePdf,
	textOffPage,
	texts,
} from "./support.ts";

async function expectResized(
	id: string,
	size: string,
	expected: [number, number],
	pages: { size?: [number, number]; indent?: number } = {},
): Promise<void> {
	const document = makeDocument(random(id), pages);
	const tool = await openDocument(document);
	await tool.run("document.resize", { size });
	const saved = await savePdf(tool);
	const sizes = saved.pages.map((page) => [Math.round(page.width), Math.round(page.height)]);
	expect(sizes).toEqual(numbers(document.pages).map(() => expected));
	const lines = linesOf(document, ...numbers(document.pages));
	for (const [index, text] of texts(saved).entries()) expect(text).toContain(lines[index]);
	expect(textOffPage(saved), "text off the resized pages").toEqual([]);
}

test("pdf.resize.a4", async () => {
	// Large pages with their text near the right edge, so only pages scaled to fit A4 keep it.
	await expectResized("pdf.resize.a4", "A4", [595, 842], { size: [1200, 1240], indent: 900 });
});

test("pdf.resize.a5", async () => {
	await expectResized("pdf.resize.a5", "A5", [420, 595]);
});
