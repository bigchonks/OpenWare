import type { CharacterRange } from "./characters-in.ts";
import { isSameRange } from "./is-same-range.ts";
import { rangeIn } from "./range-in.ts";
import { shownRange } from "./shown-range.ts";

/** Moves the browser's text cursor and selection to a range of the editable text, unless they are there. */
export function showRange(text: Element, range: CharacterRange): void {
	if (isSameRange(shownRange(text), range)) return;
	const { startContainer, startOffset, endContainer, endOffset } = rangeIn(text, range);
	const start = [startContainer, startOffset] as const;
	const end = [endContainer, endOffset] as const;
	const [from, to] = range.isBackward ? [end, start] : [start, end];
	document.getSelection()?.setBaseAndExtent(...from, ...to);
}
