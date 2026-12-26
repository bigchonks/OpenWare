import type { PressPlace } from "@openware/tool-sdk/headless";
import { type Bookmark, bookmarksIn, isHidden } from "./bookmarks.ts";
import type { ItemKind } from "./browsing.ts";
import { fieldsIn } from "./fields.ts";
import { headingsIn } from "./headings.ts";
import { readInline } from "./inline.ts";
import type { Layout, PlacedLine } from "./layout.ts";
import { lineAt } from "./movement.ts";
import { markPlace, type Note } from "./notes.ts";
import type { OpenDocument } from "./open-document.ts";
import { readingOrder } from "./passages.ts";
import { type ParagraphBlock, paragraphsWithin, type TableBlock } from "./stories.ts";

/** Something of a document that Go To goes to. */
export interface DocumentItem {
	readonly start: PressPlace;
	/** Where its text ends, for one that is selected and not only gone to. */
	readonly end?: PressPlace;
}

function itemAt({ story, number }: ParagraphBlock, offset = 0): DocumentItem {
	return { start: { in: story.where, paragraph: number, offset } };
}

function lineItem({ box: { block, line } }: PlacedLine): DocumentItem {
	return itemAt(block, line.start);
}

/** The start of the text of each page. A page that starts with rows repeated from the table's head starts after those, and one with no text where the page before does. */
function pageItems(layout: Layout): DocumentItem[] {
	let item: DocumentItem = { start: { in: null, paragraph: 1, offset: 0 } };
	return layout.pages.map(({ body }, page) => {
		const first = body.lines.find((line) => lineAt(layout, lineItem(line).start)?.page === page);
		if (first !== undefined) item = lineItem(first);
		return item;
	});
}

function lineItems({ document, lines }: Layout): DocumentItem[] {
	return paragraphsWithin(document.body)
		.flatMap((paragraph) => lines.get(paragraph) ?? [])
		.map(lineItem);
}

/** The start of each section: the document's, or what follows the last paragraph of the section before, a table's first cell too. */
function sectionItems({ body, sections }: OpenDocument): DocumentItem[] {
	const paragraphs = paragraphsWithin(body);
	return sections.flatMap((_, index) => {
		const before = body.paragraphs[(sections[index - 1]?.last ?? 0) - 1];
		const first = paragraphs[before === undefined ? 0 : paragraphs.indexOf(before) + 1];
		return first === undefined ? [] : [itemAt(first)];
	});
}

function noteItem(note: Note): DocumentItem {
	return { start: markPlace(note) };
}

function tableItem({ rows }: TableBlock): DocumentItem[] {
	const cell = rows.flatMap(({ cells }) => cells).find(({ continues }) => !continues);
	const [first] = cell === undefined ? [] : paragraphsWithin(cell.story);
	return first === undefined ? [] : [itemAt(first)];
}

function tableItems(document: OpenDocument): DocumentItem[] {
	return readingOrder(document).flatMap(({ tables }) => tables.flatMap(tableItem));
}

function equationItems(document: OpenDocument): DocumentItem[] {
	return readingOrder(document)
		.flatMap(paragraphsWithin)
		.flatMap((paragraph) =>
			readInline(paragraph.element)
				.pieces.filter(({ element }) => element.name === "m:oMath")
				.map(({ start }) => itemAt(paragraph, start)),
		);
}

/** The bookmarks that a person made, without the hidden ones. */
export function shownBookmarks(document: OpenDocument): Bookmark[] {
	return bookmarksIn(document).filter((bookmark) => !isHidden(bookmark));
}

/** How the items of each kind are found. */
const READERS: Readonly<Record<ItemKind, (layout: Layout) => readonly DocumentItem[]>> = {
	Page: pageItems,
	Section: ({ document }) => sectionItems(document),
	Line: lineItems,
	Bookmark: ({ document }) => shownBookmarks(document),
	Comment: ({ document }) => document.comments.map(({ start }) => ({ start })),
	Footnote: ({ document }) => document.notes.footnote.map(noteItem),
	Endnote: ({ document }) => document.notes.endnote.map(noteItem),
	Field: ({ document }) =>
		fieldsIn(document).map(({ paragraph, start }) => itemAt(paragraph, start)),
	Table: ({ document }) => tableItems(document),
	Graphic: ({ document }) =>
		document.drawings.map(({ paragraph, offset }) => itemAt(paragraph, offset)),
	Equation: ({ document }) => equationItems(document),
	Heading: ({ document }) => headingsIn(document).map(({ paragraph }) => itemAt(paragraph)),
};

/** The items of a kind that the document of a layout has. */
export function itemsOf(layout: Layout, kind: ItemKind): readonly DocumentItem[] {
	return READERS[kind](layout);
}
