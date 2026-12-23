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

/** What shows for each character that shows nothing itself. */
const SYMBOLS: Readonly<Record<string, string>> = {
	" ": "·",
	"\u00A0": "°",
	"\u3000": "□",
	"\t": "→",
	"\v": "↵",
	"\u00AD": "¬",
};

/** The marks of the spaces, tabs, line breaks and optional hyphens in a line. */
export function characterMarks(segments: readonly Segment[]): CharacterMark[] {
	return segments.flatMap(({ text, left, advances, size, shift }) => {
		let next = left;
		return advances.flatMap((advance, index) => {
			const at = next;
			next += advance;
			const symbol = SYMBOLS[text.charAt(index)];
			if (symbol === undefined) return [];
			return [{ symbol, left: at, width: advance > 0 ? advance : size, size, shift }];
		});
	});
}
