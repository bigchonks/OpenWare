import { t } from "../text.ts";
import { type AuthorColour, authorColour } from "./author-colour.ts";
import { changesInParagraph, type ParagraphChange } from "./changes.ts";
import { readInline } from "./inline.ts";
import type { Layout, PlacedLine } from "./layout.ts";
import { areasInLine, inTextOrder, markAfter } from "./lines.ts";
import type { OpenDocument } from "./open-document.ts";
import { objectAround } from "./places.ts";

/** A tracked change in a line, in points from the left edge of the line's column and its top. */
export interface ChangeArea {
	/** What it is called whatever its kind, and the name that tells its kind where it has one. */
	readonly name: string;
	readonly kindName: string | undefined;
	readonly colour: AuthorColour;
	/** The line that its text is marked with: under what is inserted and through what is deleted. */
	readonly line: "under" | "through" | "none";
	readonly left: number;
	readonly width: number;
	readonly top: number;
	/** The size of its text. */
	readonly size: number;
}

/** The width that a paragraph's mark shows its change in, in sizes of its text. */
const MARK_WIDTH = 0.6;

function kindName({ kind, author }: ParagraphChange): string | undefined {
	if (kind === "Inserted") return t("tracking.inserted-by", { author });
	if (kind === "Formatted") return t("tracking.formatted-by", { author });
	return kind === "Deleted" ? t("tracking.deleted-by", { author }) : undefined;
}

function lineOf({ kind }: ParagraphChange): ChangeArea["line"] {
	if (kind === "Formatted") return "none";
	return kind === "Deleted" || kind === "Moved from" ? "through" : "under";
}

/** What the parts of one change share. */
function lookOf(document: OpenDocument, change: ParagraphChange) {
	const { author } = change;
	return {
		name: t("tracking.changed-by", { author }),
		colour: authorColour(document, author),
		line: lineOf(change),
	};
}

/** The text of a change that a line shows. */
function textArea(
	document: OpenDocument,
	{ box: { line } }: PlacedLine,
	change: ParagraphChange,
): ChangeArea[] {
	const start = Math.max(change.start, line.start);
	const segment = inTextOrder(line).findLast((each) => each.start <= start);
	const size = segment?.look.size ?? line.height;
	const place = { size, top: line.baseline - size };
	return areasInLine(line, change).map((area) => ({
		...lookOf(document, change),
		...{ ...area, ...place, kindName: kindName(change) },
	}));
}

/** The paragraph's mark that a change holds, after the last line of the paragraph. */
function markArea(
	document: OpenDocument,
	{ box: { block, line } }: PlacedLine,
	change: ParagraphChange,
): ChangeArea[] {
	const { length } = readInline(block.element).text;
	if (change.end <= length || line.ended !== "paragraph") return [];
	const { size } = document.looks.paragraph(block).mark;
	const width = size * MARK_WIDTH;
	const place = { left: markAfter(line, width), width };
	return [
		{
			...lookOf(document, change),
			...place,
			...{ size, top: line.baseline - size },
			kindName: t("tracking.mark-changed-by", { author: change.author }),
		},
	];
}

/** The tracked changes that a line shows. */
export function changeAreasIn(document: OpenDocument, placed: PlacedLine): ChangeArea[] {
	return changesInParagraph(placed.box.block.element).flatMap((change) => [
		...textArea(document, placed, change),
		...markArea(document, placed, change),
	]);
}

/** How far left of the text the bar beside a changed line stands. */
const BAR_DISTANCE = 12;

/** Where the bar beside a changed line stands: in the page's left margin, or beside the text of an object. */
export function barPlaceIn({ pages }: Layout, { box: { block }, page, left }: PlacedLine): number {
	const margin = pages[page]?.margins.left ?? 0;
	const isInObject = objectAround(block.story.where) !== undefined;
	return (isInObject ? 0 : Math.min(margin - left, 0)) - BAR_DISTANCE;
}
