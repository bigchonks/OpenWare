/** Characters that stand next to each other in a line. Lengths are points. */
interface Segment {
	readonly text: string;
	readonly left: number;
	/** The room each of its characters takes. */
	readonly advances: readonly number[];
	readonly size: number;
	/** How far it is raised above the baseline. */
	readonly shift: number;
	/** Whether its first character is at its right edge. */
	readonly isRightToLeft?: boolean;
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

/** How the mark of a tab shows where the text runs from right to left. */
const TURNED_TAB = "←";

/** The marks of the characters in a line of the kinds that are shown. */
export function characterMarks(
	segments: readonly Segment[],
	isShown: (kind: CharacterKind) => boolean,
): CharacterMark[] {
	return segments.flatMap(({ text, left, advances, size, shift, isRightToLeft }) => {
		const total = advances.reduce((sum, advance) => sum + advance, 0);
		let passed = 0;
		return advances.flatMap((advance, index) => {
			const at = isRightToLeft ? left + total - passed - advance : left + passed;
			passed += advance;
			const [usual, kind] = SYMBOLS[text.charAt(index)] ?? [];
			if (usual === undefined || kind === undefined || !isShown(kind)) return [];
			const symbol = isRightToLeft && kind === "tabs" ? TURNED_TAB : usual;
			return [{ symbol, left: at, width: advance > 0 ? advance : size, size, shift }];
		});
	});
}
