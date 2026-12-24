/** Characters of an editable text, as offsets with its paragraphs joined by "\n". */
export interface CharacterRange {
	readonly start: number;
	readonly end: number;
	/** Whether the text cursor is at the start of the range, as after selecting leftwards. */
	readonly isBackward?: boolean;
}

/** How many characters of an editable text come before a place in it, its paragraphs joined by "\n". */
function offsetOf(text: Element, node: Node, offset: number): number {
	let before = 0;
	for (const paragraph of text.querySelectorAll("p")) {
		const range = document.createRange();
		range.selectNodeContents(paragraph);
		const side = range.comparePoint(node, offset);
		if (side < 0) return before;
		if (side === 0) {
			range.setEnd(node, offset);
			return before + range.toString().length;
		}
		before += paragraph.textContent.length + 1;
	}
	return Math.max(0, before - 1);
}

/** The characters that a range of the page covers, or undefined when it is not in the editable text. */
export function charactersIn(
	text: Element,
	range: AbstractRange | undefined,
): CharacterRange | undefined {
	if (range === undefined) return undefined;
	if (!text.contains(range.startContainer) || !text.contains(range.endContainer)) return undefined;
	return {
		start: offsetOf(text, range.startContainer, range.startOffset),
		end: offsetOf(text, range.endContainer, range.endOffset),
	};
}
