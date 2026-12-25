import type { PressCellIn } from "@openware/tool-sdk/headless";
import { changeParagraphs } from "./change-paragraphs.ts";
import { type Change, replaceRange, typingProperties } from "./edit-text.ts";
import { type OpenDocument, openDocument } from "./open-document.ts";
import type { OfficePackage } from "./package.ts";
import { lengthOf, storyAt, wholeRange } from "./places.ts";
import { replaceRanges } from "./replace-ranges.ts";
import type { Story } from "./stories.ts";
import { currentStamp } from "./tracking.ts";
import { childrenNamed, element, withChildren, type XmlElement } from "./xml.ts";

/** An empty paragraph with the properties of a text's first one. */
export function emptyParagraph({ paragraphs }: Story): XmlElement {
	const [first] = paragraphs;
	return element("w:p", {}, first === undefined ? [] : childrenNamed(first.element, "w:pPr"));
}

/** The document's package with no text left in some cells, which keep how they and their first paragraphs are formatted. While changes are tracked, their text stays as deleted. */
export function emptyCells(document: OpenDocument, cells: readonly PressCellIn[]): OfficePackage {
	if (currentStamp() !== undefined) {
		const deletions = cells.map((cell) => ({
			range: wholeRange(storyAt(document, cell)),
			text: "",
		}));
		return replaceRanges(document, deletions);
	}
	const changes = cells.map((place) => {
		const story = storyAt(document, place);
		const cell = story.trail.at(-1);
		if (cell === undefined) throw new Error("A cell has no element");
		const empty = (before: XmlElement) =>
			withChildren(before, [...childrenNamed(before, "w:tcPr"), emptyParagraph(story)]);
		return [{ element: cell, story }, empty] as const;
	});
	return changeParagraphs(document, new Map(changes));
}

/** The formatting of the first text in a cell. */
function firstFormat(story: Story): XmlElement | null {
	const [first] = story.paragraphs;
	if (first === undefined) return null;
	const range = { in: story.where, paragraph: 1, start: 0, to: 1, end: lengthOf(first) };
	return typingProperties(story, range) ?? null;
}

/** Types text in the first of some cells in place of what they all hold, in the formatting `format` or else that of its first text. */
export function replaceCells(
	document: OpenDocument,
	cells: readonly PressCellIn[],
	text: string,
	format: XmlElement | null,
): Change {
	const [first] = cells;
	if (first === undefined) throw new Error("No cell is selected");
	const own = format ?? firstFormat(storyAt(document, first));
	const emptied = openDocument(emptyCells(document, cells));
	const { to, end } = wholeRange(storyAt(emptied, first));
	const place = { in: first, paragraph: to, start: end, to, end };
	return replaceRange(emptied, place, text, own);
}
