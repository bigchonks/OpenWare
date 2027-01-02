import type {
	PressBookmark,
	PressCell,
	PressCellIn,
	PressField,
	PressHeaderKind,
	PressIn,
	PressLink,
	PressNote,
	PressObject,
	PressParagraph,
	PressRange,
	PressRow,
	PressRun,
	PressTable,
	PressTableBorder,
} from "@openware/tool-sdk/headless";
import { bookmarkRange, bookmarksIn } from "./bookmarks.ts";
import type { Border } from "./border.ts";
import { lineStyleOf } from "./box-elements.ts";
import { changesIn } from "./changes.ts";
import { styleSetName } from "./chosen-style-set.ts";
import { commentStates, threadOfText } from "./commented-text.ts";
import {
	currentDocument,
	documentName,
	hasUnsavedChanges,
	mode,
	redoNames,
	selection,
	undoNames,
} from "./document.ts";
import { type Drawing, holdsObject } from "./drawing.ts";
import type { DropCap } from "./drop-cap.ts";
import { fieldResult, fieldsIn } from "./fields.ts";
import { hiddenBlocks } from "./folding.ts";
import { shownLooks } from "./format-text.ts";
import { formattingMarks } from "./formatting-marks.ts";
import { type HeaderPlace, type HeaderSide, headerPlace, isSameHeader } from "./header-place.ts";
import { readInline } from "./inline.ts";
import { type Layout, layOut, type PlacedObject } from "./layout.ts";
import { linksIn } from "./links.ts";
import type { LookedPiece } from "./looks.ts";
import { lineAt, lineOver } from "./movement.ts";
import { markPlace, type Note, noteText } from "./notes.ts";
import type { OpenDocument, OpenSection } from "./open-document.ts";
import { readPageFill } from "./page-fill.ts";
import { pageStates } from "./page-states.ts";
import { namedStops } from "./paragraph-tabs.ts";
import { pictureState } from "./picture-state.ts";
import { paragraphAt, storyAt } from "./places.ts";
import { selectedThread } from "./selected-thread.ts";
import { type CellSelection, cursorPlace, rangesOf, type Selection } from "./selection.ts";
import { shownMarkRoom } from "./shown-marks.ts";
import {
	type Block,
	type ParagraphBlock,
	paragraphsWithin,
	type Story,
	type TableBlock,
} from "./stories.ts";
import { readTableFloat } from "./table-float.ts";
import type { CellFrame } from "./table-frame.ts";
import { tableOptions } from "./table-options.ts";
import { listedTableStyles, tableStyleName } from "./table-styles.ts";
import { type TextFormat, textFormat } from "./text-look.ts";

// The state as this build answers it: the core's fields, without those that features still to come add.

interface ParagraphState
	extends Pick<
		PressParagraph,
		| "kind"
		| "style"
		| "align"
		| "direction"
		| "indent"
		| "spacing"
		| "outlineLevel"
		| "tabStops"
		| "dropCap"
		| "list"
		| "page"
		| "folded"
	> {
	readonly runs: readonly (TextFormat & Pick<PressRun, "text" | "style">)[];
	readonly mark: TextFormat;
}

interface TableState
	extends Pick<
		PressTable,
		"kind" | "style" | "page" | "left" | "top" | "width" | "wrapping" | "options"
	> {
	readonly rows: readonly RowState[];
}

interface RowState extends Pick<PressRow, "height"> {
	readonly cells: readonly CellState[];
}

interface CellState extends Pick<PressCell, "width" | "fill" | "borders"> {
	readonly blocks: readonly BlockState[];
}

export type BlockState = ParagraphState | TableState;

type ObjectState = Pick<
	PressObject,
	| "name"
	| "kind"
	| "anchor"
	| "page"
	| "left"
	| "top"
	| "width"
	| "height"
	| "rotation"
	| "flipH"
	| "flipV"
	| "wrapping"
	| "fill"
	| "line"
	| "hidden"
> & {
	readonly picture: ReturnType<typeof pictureState>;
	readonly children: readonly ObjectState[];
};

/** The layout of the document that is open, as it is looked at now. */
export function currentLayout(): Layout {
	return layOut(currentDocument(), shownMarkRoom());
}

/** The first page that shows a header or footer, from 0, or -1 for one that no page does. */
export function firstPageOf({ pages }: Layout, place: HeaderPlace): number {
	return pages.findIndex((page) => isSameHeader(page[place.side].place, place));
}

/** The first page that shows a paragraph, from 1: for one of a comment, that of the text it is on. */
function pageOf(layout: Layout, paragraph: ParagraphBlock | undefined): number {
	const thread = threadOfText(layout.document, paragraph?.story.where ?? null);
	if (thread !== undefined) return pageOf(layout, paragraphAt(layout.document, thread.start));
	const line = paragraph && (layout.lines.get(paragraph)?.[0] ?? lineOver(layout, paragraph));
	if (line !== undefined) return line.page + 1;
	const place = headerPlace(paragraph?.story.where ?? null);
	return place === undefined ? 1 : Math.max(0, firstPageOf(layout, place)) + 1;
}

/** Pieces of one run as one, but where a field stands between them. */
function runStates(pieces: readonly LookedPiece[]): ParagraphState["runs"] {
	const runs: { piece: LookedPiece; text: string }[] = [];
	for (const piece of pieces) {
		const last = runs.at(-1);
		if (piece.text === "") continue;
		if (last !== undefined && last.piece.run === piece.run) last.text += piece.text;
		else runs.push({ piece, text: piece.text });
	}
	return runs.map(({ piece, text }) => ({ ...textFormat(piece.look), text, style: piece.style }));
}

function dropCapState(dropCap: DropCap | undefined): ParagraphState["dropCap"] {
	if (dropCap === undefined) return null;
	const { text, position, lines } = dropCap;
	return { text, position, lines };
}

function paragraphState(layout: Layout, block: ParagraphBlock): ParagraphState {
	const { look, style, pieces, mark, list, dropCap } = layout.document.looks.paragraph(block);
	const label = layout.labelOf(block);
	return {
		kind: "paragraph",
		style,
		align: look.align,
		direction: look.direction,
		indent: look.indent,
		spacing: look.spacing,
		outlineLevel: look.outline,
		tabStops: namedStops(look.tabs),
		dropCap: dropCapState(dropCap),
		list: list === undefined || label === undefined ? null : { label, level: list.level + 1 },
		runs: runStates(pieces),
		mark: textFormat(mark),
		page: pageOf(layout, block),
		folded: hiddenBlocks(layout.document).has(block),
	};
}

function borderState(border: Border | null): PressTableBorder | null {
	if (border === null) return null;
	const { style, lineWidth, colour, colourName } = border;
	const theme = colourName.startsWith("#") ? null : colourName;
	return { style: lineStyleOf(style) ?? style, width: lineWidth, colour: { hex: colour, theme } };
}

/** The fill of a cell and the lines round and across it. */
function cellLook(frame: CellFrame | undefined): Pick<CellState, "fill" | "borders"> {
	const { shading = null, borders, diagonals } = frame ?? {};
	const hex = shading?.hex ?? null;
	return {
		fill: hex === null ? null : { hex, theme: shading?.fill?.theme ?? null },
		borders: {
			top: borderState(borders?.top ?? null),
			bottom: borderState(borders?.bottom ?? null),
			left: borderState(borders?.left ?? null),
			right: borderState(borders?.right ?? null),
			diagonalDown: borderState(diagonals?.down ?? null),
			diagonalUp: borderState(diagonals?.up ?? null),
		},
	};
}

function tableState(layout: Layout, table: TableBlock): TableState {
	const { styles } = layout.document.looks;
	const [first] = table.rows.flatMap((row) => row.cells);
	const { left = 0, top = 0, frame, heights } = layout.tables.get(table) ?? {};
	return {
		kind: "table",
		style: tableStyleName(styles, first?.story.tableStyle?.id),
		rows: table.rows.map((row, index) => ({
			height: heights?.get(index)?.height ?? 0,
			cells: row.cells.map((cell, at) => ({
				blocks: cell.continues ? [] : blockStates(layout, cell.story),
				width: frame?.rows[index]?.cells[at]?.width ?? 0,
				...cellLook(frame?.rows[index]?.cells[at]),
			})),
		})),
		page: pageOf(layout, first?.story.paragraphs[0]),
		...{ left, top, width: frame?.width ?? 0 },
		wrapping: readTableFloat(table) === undefined ? "none" : "around",
		options: tableOptions(table.element),
	};
}

function blockStates(layout: Layout, story: Story): BlockState[] {
	return story.blocks.map((block) =>
		block.kind === "paragraph" ? paragraphState(layout, block) : tableState(layout, block),
	);
}

/** The kinds of header or footer that a section uses and takes from the section before it. */
function linkedKinds(
	{ shown, headers, footers }: Pick<OpenSection, "shown" | "headers" | "footers">,
	number: number,
	side: HeaderSide,
): PressHeaderKind[] {
	const own = side === "header" ? headers : footers;
	const used = Object.values(shown[side]).map(({ where }) => headerPlace(where)?.kind ?? "primary");
	return number === 1 ? [] : used.filter((kind) => own[kind] === undefined);
}

/** Whether a header or footer is the one of the section before it. */
export function isLinkedHeader({ sections }: OpenDocument, place: HeaderPlace): boolean {
	const own = sections[place.section - 1];
	return own !== undefined && linkedKinds(own, place.section, place.side).includes(place.kind);
}

function sectionStates({ body, sections }: OpenDocument) {
	return sections.map(
		({ width, height, orientation, margins, gutter, last, ...section }, index) => ({
			...{ width, height, orientation, margins, gutter },
			verticalAlignment: section.verticalAlignment,
			columns: section.columns.map(({ width: own, spacing }) => ({ width: own, spacing })),
			first: (sections[index - 1]?.last ?? 0) + 1,
			last: Math.min(last, body.paragraphs.length),
			linkedHeaders: linkedKinds(section, index + 1, "header"),
			linkedFooters: linkedKinds(section, index + 1, "footer"),
		}),
	);
}

/** The objects in line in the order of the text, then the floating ones from back to front. */
export function orderedObjects({ objects }: Pick<Layout, "objects">): PlacedObject[] {
	const layer = ({ drawing }: PlacedObject) => {
		if (drawing.wrapping === "in-line") return 0;
		return drawing.wrapping === "behind" ? 1 : 2;
	};
	const inOrder = (one: PlacedObject, other: PlacedObject) => {
		if (layer(one) !== layer(other)) return layer(one) - layer(other);
		return one.drawing.wrapping === "in-line" ? 0 : one.drawing.order - other.drawing.order;
	};
	return [...objects].sort(inOrder);
}

/** An object as the state tells it, hidden with a group around it that is. */
function objectState(placed: PlacedObject, isGroupHidden = false): ObjectState {
	const { anchored, drawing, page, left, top } = placed;
	const { paragraph, offset } = anchored;
	const { name, kind, width, height, rotation, flipH, flipV, wrapping, fill, line } = drawing;
	const colour = (each: Drawing["fill"]["colour"]) =>
		each === null ? null : { hex: each.hex, theme: each.theme };
	const at = wrapping === "in-line" ? offset : null;
	const hidden = isGroupHidden || drawing.hidden;
	return {
		...{ name, kind, width, height, rotation, flipH, flipV, wrapping },
		anchor: { in: paragraph.story.where, paragraph: paragraph.number, offset: at },
		...{ page: page + 1, left, top },
		fill: { kind: fill.kind, colour: colour(fill.colour) },
		line: { kind: line.kind, colour: colour(line.colour), width: line.width },
		picture: pictureState(drawing),
		hidden,
		children: drawing.children.map((child) => {
			const corner = {
				left: left + child.left - drawing.left,
				top: top + child.top - drawing.top,
			};
			return objectState({ ...placed, ...corner, drawing: child }, hidden);
		}),
	};
}

/** The text of the cells of a row, joined by tabs. */
function rowText(stories: readonly Story[]): string {
	return stories.map((story) => paragraphsWithin(story).map(plainText).join(" ")).join("\t");
}

/** The text of a table, its rows joined by line ends. */
function tableText(table: TableBlock): string {
	return table.rows.map(({ cells }) => rowText(cells.map(({ story }) => story))).join("\n");
}

/** The text of selected cells, as that of a table with them alone. */
function cellsText(document: OpenDocument, { cells }: CellSelection): string {
	const rows = Map.groupBy(cells, ({ row }) => row);
	return [...rows.values()]
		.map((row) => rowText(row.map((cell) => storyAt(document, cell))))
		.join("\n");
}

function plainText({ element }: ParagraphBlock): string {
	return readInline(element).text;
}

/** The text of a paragraph, or of a table with its rows joined by line ends. */
export function blockText(block: Block): string {
	return block.kind === "table" ? tableText(block) : plainText(block);
}

/** The text of a range, its paragraphs joined by line ends. */
function rangeText(document: OpenDocument, range: PressRange): string {
	const { blocks, paragraphs } = storyAt(document, range.in);
	const first = paragraphs[range.paragraph - 1];
	const last = paragraphs[range.to - 1];
	if (first === undefined || last === undefined) return "";
	const inside = blocks.slice(blocks.indexOf(first), blocks.indexOf(last) + 1);
	return inside
		.map((block) => {
			const text = blockText(block);
			if (block.kind === "table") return text;
			const end = block === last ? range.end : text.length;
			return text.slice(block === first ? range.start : 0, end);
		})
		.join("\n");
}

/** The selected text or cells as they are copied, empty for objects. */
export function selectedText(document: OpenDocument, selected: Selection): string {
	if (selected.kind === "objects") return "";
	if (selected.kind === "cells") return cellsText(document, selected);
	return rangesOf(selected)
		.map((range) => rangeText(document, range))
		.join("\n");
}

/** The place whose page the status tells: the cursor's, or the first selected object's. */
export function selectedPage(layout: Layout, selected: Selection): number {
	const cursor = cursorPlace(selected);
	const place = threadOfText(layout.document, cursor?.in ?? null)?.start ?? cursor;
	if (place !== undefined) return (lineAt(layout, place)?.page ?? 0) + 1;
	const [name] = selected.kind === "objects" ? selected.names : [];
	const placed = layout.objects.find((each) => holdsObject(each.drawing, name));
	return (placed?.page ?? 0) + 1;
}

const NO_CELLS: readonly PressCellIn[] = [];

function selectionState(layout: Layout, selected: Selection) {
	const page = selectedPage(layout, selected);
	const comment = selectedThread(layout.document)?.number ?? null;
	const none = { cursor: null, ranges: [], text: "", cells: NO_CELLS, objects: [], page, comment };
	if (selected.kind === "objects") return { ...none, objects: selected.names };
	const cursor = cursorPlace(selected) ?? null;
	const text = selectedText(layout.document, selected);
	if (selected.kind === "cells") return { ...none, cursor, text, cells: selected.cells };
	return { ...none, cursor, text, ranges: rangesOf(selected) };
}

function nameText(story: Story): { in: PressIn; story: Story }[] {
	return story.where === null ? [] : [{ in: story.where, story }];
}

/** The value that all of a list hold, or undefined when they differ or there are none. */
function sameValue<Value>([first, ...others]: readonly Value[]): Value | undefined {
	return others.every((each) => each === first) ? first : undefined;
}

/** What the Font and Font Size boxes show. */
function fontBoxes() {
	const looks = shownLooks();
	return {
		font: sameValue(looks.map((look) => look.font)) ?? "",
		size: sameValue(looks.map((look) => look.size)) ?? null,
	};
}

function linkStates(document: OpenDocument): PressLink[] {
	return linksIn(document).map(({ paragraph, start, end, address, place, screenTip }) => ({
		...{ in: paragraph.story.where, paragraph: paragraph.number, start },
		...{ to: paragraph.number, end, address, place, screenTip },
	}));
}

function bookmarkStates(document: OpenDocument): PressBookmark[] {
	return bookmarksIn(document).map((bookmark) => ({
		name: bookmark.name,
		...bookmarkRange(bookmark),
	}));
}

function fieldStates(document: OpenDocument): PressField[] {
	return fieldsIn(document).map((field) => ({
		...{ in: field.paragraph.story.where, paragraph: field.paragraph.number, start: field.start },
		...{ to: field.to.number, end: field.end },
		...{ code: field.code, result: fieldResult(field), locked: field.locked, showsCode: false },
	}));
}

function noteStates(layout: Layout, notes: readonly Note[]): PressNote[] {
	return notes.map((note) => ({
		mark: note.mark,
		text: noteText(note),
		at: markPlace(note),
		page: pageOf(layout, note.story.paragraphs[0]),
	}));
}

/** The state of the document that is open. */
export function documentState() {
	const layout = currentLayout();
	const { document } = layout;
	const { name, colourScheme, colours, fonts, formats } = document.looks.theme;
	const effects = formats?.attributes.name ?? "";
	return {
		document: {
			name: documentName(),
			unsaved: hasUnsavedChanges(),
			theme: { name, colourScheme, colours, fonts, effects },
			sections: sectionStates(document),
			mirrorMargins: document.mirrorMargins,
			styleSet: styleSetName(document),
			pageFill: readPageFill(document),
		},
		body: blockStates(layout, document.body),
		texts: document.stories
			.flatMap(nameText)
			.map(({ in: where, story }) => ({ in: where, blocks: blockStates(layout, story) })),
		objects: orderedObjects(layout).map((placed) => objectState(placed)),
		pages: pageStates(layout),
		links: linkStates(document),
		bookmarks: bookmarkStates(document),
		fields: fieldStates(document),
		footnotes: noteStates(layout, document.notes.footnote),
		endnotes: noteStates(layout, document.notes.endnote),
		tableStyles: listedTableStyles(document.looks.styles),
		selection: selectionState(layout, selection()),
		changes: changesIn(document),
		comments: commentStates(document),
		mode: mode(),
		fontBoxes: fontBoxes(),
		formattingMarks: formattingMarks(),
		undo: undoNames(),
		redo: redoNames(),
	};
}
