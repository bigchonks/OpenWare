import type { CharacterRange } from "./characters-in.ts";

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

/** The part of the page that shows a range of an editable text. */
export function rangeIn(text: Element, { start, end }: CharacterRange): Range {
	const range = document.createRange();
	range.setStart(...placeOf(text, start));
	range.setEnd(...placeOf(text, end));
	return range;
}
