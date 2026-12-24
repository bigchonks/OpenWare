import { cursorAfter } from "./cursor-after.ts";

interface CharacterRange {
	readonly start: number;
	readonly end: number;
}

interface Deletion {
	readonly unit: "character" | "word";
	readonly direction: "forward" | "back";
}

/** The characters of a text that Backspace or Delete removes: those selected, else what a move of the cursor passes over. */
export function deletedRange(
	text: string,
	{ start, end }: CharacterRange,
	{ unit, direction }: Deletion,
): CharacterRange {
	if (start < end) return { start, end };
	const other = cursorAfter(text, { cursor: start, unit, direction, isSelecting: true });
	return { start: Math.min(start, other), end: Math.max(start, other) };
}
