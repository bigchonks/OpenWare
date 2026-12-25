// @vitest-environment node
import { loadFont } from "@openware/typesetting";
import fontkit from "@pdf-lib/fontkit";
import { expect, it } from "vitest";
import { withEvenGlyphs } from "./even-glyphs.ts";

const TEXT = "Launch plan: Ünïcode";

/** The outlines of a text's glyphs in a font. */
function outlines(bytes: Uint8Array): string[] {
	const { glyphs } = fontkit.create(bytes).layout(TEXT);
	return glyphs.map((glyph) => glyph.path.toSVG());
}

it("draws every glyph as before, each from an even place", async () => {
	const font = await loadFont("Inter", { bold: false, italic: false });
	const even = withEvenGlyphs(font);
	expect(outlines(even)).toEqual(outlines(font));
	expect(withEvenGlyphs(even).slice(-1000)).toEqual(even.slice(-1000));
});

/** The font as a PDF keeps it, with only the glyphs of the text. */
function subsetOf(bytes: Uint8Array): Promise<Uint8Array> {
	const font = fontkit.create(bytes);
	const subset = font.createSubset();
	for (const glyph of font.layout(TEXT).glyphs) subset.includeGlyph(glyph);
	return new Promise((resolve) => {
		const chunks: Uint8Array[] = [];
		const stream = subset.encodeStream();
		stream.on("data", (chunk) => chunks.push(chunk));
		stream.on("end", () => resolve(new Uint8Array(Buffer.concat(chunks))));
	});
}

it("leaves no glyph blank among those that a PDF keeps", async () => {
	const font = await loadFont("Inter", { bold: false, italic: false });
	const kept = fontkit.create(await subsetOf(withEvenGlyphs(font)));
	const drawn = new Set(outlines(font));
	const subset = Array.from({ length: kept.numGlyphs - 1 }, (_, index) => kept.getGlyph(index + 1));
	const shapes = new Set(subset.map((glyph) => glyph.path.toSVG()));
	expect([...drawn].filter((outline) => !shapes.has(outline))).toEqual([]);
});
