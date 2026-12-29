/** Characters that stand next to each other in a line. Lengths are points. */
interface Segment {
	readonly text: string;
	readonly left: number;
	/** The room each of its characters takes. */
	readonly advances: readonly number[];
	readonly size: number;
	/** How far it is raised above the baseline. */
	readonly shift: number;
}

/** The mark of one character, drawn in the middle of its room. */
export interface CharacterMark {
	readonly symbol: string;
	readonly left: number;
	readonly width: number;
	readonly size: number;
	readonly shift: number;
}

type CharacterKind = "spaces" | "tabs" | "paragraphs" | "hyphens";

/** What shows for each character that shows nothing itself, and with which marks: a line break does with those of paragraphs. */
const SYMBOLS: Readonly<Record<string, readonly [string, CharacterKind]>> = {
	" ": ["·", "spaces"],
	"\u00A0": ["°", "spaces"],
	"\u3000": ["□", "spaces"],
	"\t": ["→", "tabs"],
	"\v": ["↵", "paragraphs"],
	"\u00AD": ["¬", "hyphens"],
};

/** The marks of the characters in a line of the kinds that are shown. */
export function characterMarks(
	segments: readonly Segment[],
	isShown: (kind: CharacterKind) => boolean,
): CharacterMark[] {
	return segments.flatMap(({ text, left, advances, size, shift }) => {
		let next = left;
		return advances.flatMap((advance, index) => {
			const at = next;
			next += advance;
			const [symbol, kind] = SYMBOLS[text.charAt(index)] ?? [];
			if (symbol === undefined || kind === undefined || !isShown(kind)) return [];
			return [{ symbol, left: at, width: advance > 0 ? advance : size, size, shift }];
		});
	});
}
