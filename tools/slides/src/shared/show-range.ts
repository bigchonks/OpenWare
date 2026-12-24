import type { CharacterRange } from "./characters-in.ts";
import { isSameRange } from "./is-same-range.ts";
import { shownRange } from "./shown-range.ts";

type Place = readonly [node: Node, offset: number];

function placeIn(paragraph: Element, offset: number): Place {
	const walker = document.createTreeWalker(paragraph, NodeFilter.SHOW_TEXT);
	let left = offset;
	for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
		const length = node.textContent?.length ?? 0;
		if (left <= length) return [node, left];
		left -= length;
	}
	return [paragraph, 0];
}

/** The place in an editable text after `offset` of its characters. */
function placeOf(text: Element, offset: number): Place {
	let left = offset;
	for (const paragraph of text.querySelectorAll("p")) {
		const { length } = paragraph.textContent;
		if (left <= length) return placeIn(paragraph, left);
		left -= length + 1;
	}
	return [text, text.childNodes.length];
}

/** Moves the browser's text cursor and selection to a range of the editable text, unless they are there. */
export function showRange(text: Element, range: CharacterRange): void {
	if (isSameRange(shownRange(text), range)) return;
	const [start, end] = [placeOf(text, range.start), placeOf(text, range.end)];
	const [from, to] = range.isBackward ? [end, start] : [start, end];
	document.getSelection()?.setBaseAndExtent(...from, ...to);
}
