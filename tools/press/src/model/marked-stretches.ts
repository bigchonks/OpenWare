import type { PressRange } from "@openware/tool-sdk/headless";
import type { OpenDocument } from "./open-document.ts";
import { lengthOf, storyAt } from "./places.ts";
import type { XmlElement } from "./xml.ts";

/** A stretch of a paragraph's characters. */
interface CharacterStretch {
	readonly start: number;
	readonly end: number;
}

/** The stretches of each paragraph that something marks, by the paragraph's element. */
export type MarkedStretches = ReadonlyMap<XmlElement, readonly CharacterStretch[]>;

/** Each paragraph that a range is in, with the part of it that the range covers. */
function coveredParagraphs(
	document: OpenDocument,
	range: PressRange,
): [XmlElement, CharacterStretch][] {
	const { paragraphs } = storyAt(document, range.in);
	return paragraphs.slice(range.paragraph - 1, range.to).map((paragraph) => {
		const start = paragraph.number === range.paragraph ? range.start : 0;
		const end = paragraph.number === range.to ? range.end : lengthOf(paragraph);
		return [paragraph.element, { start, end }];
	});
}

/** The stretches of paragraphs that ranges cover. */
export function markedStretches(
	document: OpenDocument,
	ranges: readonly PressRange[],
): MarkedStretches {
	const marked = new Map<XmlElement, CharacterStretch[]>();
	for (const [element, stretch] of ranges.flatMap((range) => coveredParagraphs(document, range))) {
		const known = marked.get(element);
		if (known === undefined) marked.set(element, [stretch]);
		else known.push(stretch);
	}
	return marked;
}
