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

/** How the characters of a text are laid out, besides by their format. */
export interface LetterLayout {
	/** What shrinking the text leaves of its size. */
	readonly scale: number;
	/** Whether they stand one above the other, so that a line is as long as they are high. */
	readonly isStacked: boolean;
}

/** The width of a character in a font, in the unit of `size`. */
export function widthIn({ font }: TextFace, character: string, size: number): number {
	const { advanceWidth } = font.glyphForCodePoint(character.codePointAt(0) ?? 0);
	return (advanceWidth * size) / font.unitsPerEm;
}

/** The room down a line that a character takes that stands above the next one. */
export function heightIn({ font }: TextFace, size: number): number {
	return ((font.ascent - font.descent) * size) / font.unitsPerEm;
}

/** The length along its line of what is drawn for a character, which may be two capitals. */
function drawnLength(face: TextFace, drawn: string, size: number, isStacked: boolean): number {
	if (isStacked) return [...drawn].length * heightIn(face, size);
	return [...drawn].reduce((total, each) => total + widthIn(face, each, size), 0);
}

/** The characters of a stretch of text whose letters are drawn at one size. */
async function measureStretch(
	{ text, share }: { text: string; share: number },
	format: LetterFormat,
	{ scale, isStacked }: LetterLayout,
): Promise<MeasuredCharacter[]> {
	const usual = await faceOf(format);
	const size = format.size * scale * offsetShare(format.offset) * share;
	const spacing = format.spacing * scale;
	const measured: MeasuredCharacter[] = [];
	for (const character of text) {
		const drawn = format.caps === "none" ? character : character.toUpperCase();
		const isHeld = usual.font.hasGlyphForCodePoint(drawn.codePointAt(0) ?? 0);
		const face = isHeld ? usual : await faceForCharacter(format, drawn);
		// The line that a tab is in decides how wide it is.
		const isTab = character === "\t";
		const width = isTab ? 0 : drawnLength(face, drawn, size, isStacked) + spacing;
		measured.push({ text: drawn, face, size, width });
		if (character.length === 2) measured.push({ text: "", face, size, width: 0 });
	}
	return measured;
}

/** The characters of a text in a format, each as wide as it is drawn. The second half of a character of two has no width, nor has a tab. */
export async function measureCharacters(
	text: string,
	format: LetterFormat,
	layout: LetterLayout,
): Promise<MeasuredCharacter[]> {
	const stretches = letterStretches(text, format.caps);
	const measured = stretches.map((stretch) => measureStretch(stretch, format, layout));
	return (await Promise.all(measured)).flat();
}

/** What breaking a paragraph into lines takes. */
export async function measureParagraph(
	paragraph: DrawnParagraph,
	layout: LetterLayout,
): Promise<MeasuredParagraph> {
	const { runs, align, isRightToLeft, marginLeft, indent, bullet, tabs } = paragraph;
	const characters = await Promise.all(runs.map((run) => measureCharacters(run.text, run, layout)));
	return {
		text: runs.map((run) => run.text).join(""),
		widths: characters.flat().map(({ width }) => width),
		align,
		isRightToLeft,
		marginLeft,
		tabs,
		// A bullet or number fills the space that a hanging indent leaves before the text.
		indent: listKind(bullet) === "none" ? indent : Math.max(0, indent),
	};
}
