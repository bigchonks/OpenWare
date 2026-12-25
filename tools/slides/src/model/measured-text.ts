import { listKind } from "./bullet.ts";
import { letterStretches, offsetShare } from "./letter-sizes.ts";
import type { DrawnParagraph } from "./text.ts";
import { type FaceFormat, faceForCharacter, faceOf, type TextFace } from "./text-faces.ts";
import type { MeasuredParagraph } from "./text-lines.ts";

/** A character of a text, or half of one that takes two places in it. */
export interface MeasuredCharacter {
	/** What is drawn for it, such as its capital; empty for the second half. */
	readonly text: string;
	readonly face: TextFace;
	/** The size it is drawn at, and its width with the space after it, in points. */
	readonly size: number;
	readonly width: number;
}

/** What of a text's formatting its characters' sizes and widths depend on. */
export interface LetterFormat extends FaceFormat {
	/** In points, as are the spaces added after its characters. */
	readonly size: number;
	readonly spacing: number;
	readonly offset: number;
	readonly caps: "none" | "small" | "all";
}

/** How many spaces a tab is as wide as. */
const TAB_SPACES = 8;

/** The width of a character in a font, in the unit of `size`. */
function widthIn({ font }: TextFace, character: string, size: number): number {
	const isTab = character === "\t";
	const { advanceWidth } = font.glyphForCodePoint((isTab ? " " : character).codePointAt(0) ?? 0);
	return ((isTab ? TAB_SPACES : 1) * advanceWidth * size) / font.unitsPerEm;
}

/** The width of what is drawn for a character, which may be two capitals. */
function drawnWidth(face: TextFace, drawn: string, size: number): number {
	return [...drawn].reduce((total, each) => total + widthIn(face, each, size), 0);
}

/** The characters of a stretch of text whose letters are drawn at one size. */
async function measureStretch(
	{ text, share }: { text: string; share: number },
	format: LetterFormat,
	scale: number,
): Promise<MeasuredCharacter[]> {
	const usual = await faceOf(format);
	const size = format.size * scale * offsetShare(format.offset) * share;
	const spacing = format.spacing * scale;
	const measured: MeasuredCharacter[] = [];
	for (const character of text) {
		const drawn = format.caps === "none" ? character : character.toUpperCase();
		const isHeld = usual.font.hasGlyphForCodePoint(drawn.codePointAt(0) ?? 0);
		const face = isHeld ? usual : await faceForCharacter(format, drawn);
		measured.push({ text: drawn, face, size, width: drawnWidth(face, drawn, size) + spacing });
		if (character.length === 2) measured.push({ text: "", face, size, width: 0 });
	}
	return measured;
}

/** The characters of a text in a format, each as wide as it is drawn. The second half of a character of two has no width. `scale` is what shrinking the text leaves of its size. */
export async function measureCharacters(
	text: string,
	format: LetterFormat,
	scale: number,
): Promise<MeasuredCharacter[]> {
	const stretches = letterStretches(text, format.caps);
	const measured = stretches.map((stretch) => measureStretch(stretch, format, scale));
	return (await Promise.all(measured)).flat();
}

/** What breaking a paragraph into lines takes. `scale` is what shrinking the text leaves of its size. */
export async function measureParagraph(
	paragraph: DrawnParagraph,
	scale: number,
): Promise<MeasuredParagraph> {
	const { runs, align, isRightToLeft, marginLeft, indent, bullet } = paragraph;
	const characters = await Promise.all(runs.map((run) => measureCharacters(run.text, run, scale)));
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
