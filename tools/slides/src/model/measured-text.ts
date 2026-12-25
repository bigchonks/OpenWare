import { listKind } from "./bullet.ts";
import type { DrawnParagraph } from "./text.ts";
import { type FaceFormat, faceForCharacter, faceOf, type TextFace } from "./text-faces.ts";
import type { MeasuredParagraph } from "./text-lines.ts";

/** A character of a text, or half of one that takes two places in it. */
export interface MeasuredCharacter {
	readonly face: TextFace;
	/** Its width, in the unit of the size it was measured at. */
	readonly width: number;
}

/** How many spaces a tab is as wide as. */
const TAB_SPACES = 8;

/** The width of a character in a font, in the unit of `size`. */
function widthIn({ font }: TextFace, character: string, size: number): number {
	const isTab = character === "\t";
	const { advanceWidth } = font.glyphForCodePoint((isTab ? " " : character).codePointAt(0) ?? 0);
	return ((isTab ? TAB_SPACES : 1) * advanceWidth * size) / font.unitsPerEm;
}

/** The characters of a text in a format, `size` points high. The second half of a character of two has no width. */
export async function measureCharacters(
	text: string,
	format: FaceFormat,
	size: number,
): Promise<MeasuredCharacter[]> {
	const usual = await faceOf(format);
	const measured: MeasuredCharacter[] = [];
	for (const character of text) {
		const point = character.codePointAt(0) ?? 0;
		const isHeld = usual.font.hasGlyphForCodePoint(point);
		const face = isHeld ? usual : await faceForCharacter(format, character);
		measured.push({ face, width: widthIn(face, character, size) });
		if (character.length === 2) measured.push({ face, width: 0 });
	}
	return measured;
}

/** What breaking a paragraph into lines takes. `scale` is what shrinking the text leaves of its size. */
export async function measureParagraph(
	paragraph: DrawnParagraph,
	scale: number,
): Promise<MeasuredParagraph> {
	const { runs, align, isRightToLeft, marginLeft, indent, bullet } = paragraph;
	const characters = await Promise.all(
		runs.map((run) => measureCharacters(run.text, run, run.size * scale)),
	);
	return {
		text: runs.map((run) => run.text).join(""),
		widths: characters.flat().map(({ width }) => width),
		align,
		isRightToLeft,
		marginLeft,
		// A bullet or number fills the space that a hanging indent leaves before the text.
		indent: listKind(bullet) === "none" ? indent : Math.max(0, indent),
	};
}
