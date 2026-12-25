import { loadFont } from "@openware/typesetting";
import fontkit from "@pdf-lib/fontkit";
import { expect, test } from "vitest";
import { evenGlyphs } from "./even-glyphs.ts";

/** Where the outline of each glyph starts in a font whose places are 32 bits long. */
function placesOf(bytes: Uint8Array): number[] {
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const tables = Array.from({ length: view.getUint16(4) }, (_, at) => 12 + 16 * at);
	const loca = tables.find((at) => view.getUint32(at) === 0x6c6f6361) ?? 0;
	const [start, length] = [view.getUint32(loca + 8), view.getUint32(loca + 12)];
	return Array.from({ length: length / 4 }, (_, at) => view.getUint32(start + 4 * at));
}

test("Every glyph starts at an even place and keeps its outline", async () => {
	const inter = await loadFont("Inter");
	expect(placesOf(inter).some((place) => place % 2 === 1)).toBe(true);
	const even = evenGlyphs(inter);
	expect(placesOf(even).every((place) => place % 2 === 0)).toBe(true);
	const outline = (bytes: Uint8Array, character: string) =>
		fontkit.create(bytes).layout(character).glyphs[0]?.path.toSVG();
	for (const character of ["Q", "e", "é", "ﬁ"]) {
		expect(outline(even, character)).toBe(outline(inter, character));
	}
});

test("A font whose glyphs start at even places already, or that is damaged, stays as it is", async () => {
	const liberation = await loadFont("Liberation Sans");
	expect(evenGlyphs(liberation)).toBe(liberation);
	const damaged = new Uint8Array([1, 2, 3]);
	expect(evenGlyphs(damaged)).toBe(damaged);
});
