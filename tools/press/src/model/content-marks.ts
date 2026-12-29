import type { PressRange } from "@openware/tool-sdk/headless";
import { type Bookmark, bookmarksIn, isHidden } from "./bookmarks.ts";
import { currentDocument, selection } from "./document.ts";
import { type DocumentField, fieldsIn } from "./fields.ts";
import { readInline } from "./inline.ts";
import type { PlacedLine } from "./layout.ts";
import { areaInLine, offsetToX } from "./lines.ts";
import { markedStretches } from "./marked-stretches.ts";
import type { OpenDocument } from "./open-document.ts";
import { option } from "./options.ts";
import { paragraphAt, sameWhere } from "./places.ts";
import { remembered } from "./remembered.ts";
import { compareSpots, endsOf } from "./selection.ts";
import type { XmlElement } from "./xml.ts";

// What the options show of a document beside its text: where its fields and its bookmarks are.

/** A link, which looks like one without any shading. */
const LINK_CODE = /^HYPERLINK\b/i;

function rangeOfField({ paragraph, start, to, end }: DocumentField): PressRange {
	return { in: paragraph.story.where, paragraph: paragraph.number, start, to: to.number, end };
}

/** Whether a range starts before another one ends, in the same text. */
function reaches(range: PressRange, other: PressRange): boolean {
	const end = { paragraph: range.to, offset: range.end };
	const start = { paragraph: other.paragraph, offset: other.start };
	return sameWhere(range.in, other.in) && compareSpots(end, start) > 0;
}

/** The ranges of the results of fields, none inside another. */
const shadedRanges = remembered((document: OpenDocument): PressRange[] => {
	const ranges: PressRange[] = [];
	for (const field of fieldsIn(document)) {
		const range = rangeOfField(field);
		const around = ranges.at(-1);
		const isInside = around !== undefined && reaches(around, range);
		if (!isInside && !LINK_CODE.test(field.code)) ranges.push(range);
	}
	return ranges;
});

const everyField = remembered((document: OpenDocument) =>
	markedStretches(document, shadedRanges(document)),
);

/** Whether the cursor is in a range, or any of it is selected. */
function isTouched(range: PressRange): boolean {
	const selected = selection();
	if (selected.kind !== "text" || !sameWhere(selected.in, range.in)) return false;
	const { start, end } = endsOf(selected);
	const isBefore = compareSpots(end, { paragraph: range.paragraph, offset: range.start }) < 0;
	const isAfter = compareSpots(start, { paragraph: range.to, offset: range.end }) > 0;
	return !isBefore && !isAfter;
}

/** The parts of a line that fields fill and the options shade. */
export function shadedAreas({ box: { block, line } }: PlacedLine) {
	const shading = option("fieldShading");
	const document = currentDocument();
	if (shading === "Never" || !everyField(document).has(block.element)) return [];
	const shaded =
		shading === "Always"
			? everyField(document)
			: markedStretches(document, shadedRanges(document).filter(isTouched));
	return (shaded.get(block.element) ?? []).flatMap((stretch) => areaInLine(line, stretch) ?? []);
}

/** Where a bookmark starts or ends in a paragraph. */
interface BookmarkEdge {
	readonly side: "start" | "end";
	readonly offset: number;
}

const bookmarkEdges = remembered((document: OpenDocument) => {
	const edges = new Map<XmlElement, BookmarkEdge[]>();
	const add = (place: Bookmark["start"], side: BookmarkEdge["side"]) => {
		const { element } = paragraphAt(document, place);
		edges.set(element, [...(edges.get(element) ?? []), { side, offset: place.offset }]);
	};
	for (const bookmark of bookmarksIn(document)) {
		if (isHidden(bookmark)) continue;
		add(bookmark.start, "start");
		add(bookmark.end, "end");
	}
	return edges;
});

/** The brackets round the text of bookmarks that stand in a line, by how far they are from its column's left edge. */
export function bookmarkBrackets({ box: { block, line } }: PlacedLine) {
	if (!option("showBookmarks")) return [];
	const edges = bookmarkEdges(currentDocument()).get(block.element) ?? [];
	const { length } = readInline(block.element).text;
	const isIn = ({ side, offset }: BookmarkEdge) => {
		if (offset < line.start || offset > line.end) return false;
		if (side === "start") return offset < line.end || line.end >= length;
		return offset > line.start || line.start === 0;
	};
	return edges.filter(isIn).map(({ side, offset }) => ({ side, left: offsetToX(line, offset) }));
}
