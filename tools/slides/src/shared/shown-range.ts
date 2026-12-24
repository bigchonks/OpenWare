import { type CharacterRange, charactersIn } from "./characters-in.ts";

/** Whether the browser's text cursor is at the start of what is selected. */
function isBackward({ anchorNode, anchorOffset, isCollapsed }: Selection, range: Range): boolean {
	const startsAtEnd = anchorNode === range.endContainer && anchorOffset === range.endOffset;
	return startsAtEnd && !isCollapsed;
}

/** The characters of an editable text that the browser shows as selected. */
export function shownRange(text: Element): CharacterRange | undefined {
	const selection = document.getSelection();
	if (selection === null || selection.rangeCount === 0) return undefined;
	const range = selection.getRangeAt(0);
	const characters = charactersIn(text, range);
	return characters && { ...characters, isBackward: isBackward(selection, range) };
}
