import type { Font } from "@pdf-lib/fontkit";

/** The width of each character of a text in a font, in the unit of `size`. The second half of a character of two has none. */
export function characterWidths(text: string, font: Font, size: number): number[] {
	return [...text].flatMap((character) => {
		const glyph = font.glyphForCodePoint(character.codePointAt(0) ?? 0);
		const width = (glyph.advanceWidth / font.unitsPerEm) * size;
		return character.length === 1 ? [width] : [width, 0];
	});
}
