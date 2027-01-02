import type { PressPlace, PressRange } from "@openware/tool-sdk/headless";
import { drawnObjects } from "./drawn-objects.ts";
import { cellWithText } from "./grid-cells.ts";
import type { HeaderSide } from "./header-place.ts";
import type { LaidPage, Layout, PlacedCell, PlacedLine, PlacedObject } from "./layout.ts";
import {
	areasInLine,
	characterAt,
	inTextOrder,
	type Line,
	markAfter,
	offsetToX,
	type Segment,
	type Slot,
	xToOffset,
} from "./lines.ts";
import { lineAt, lineEnd, linesOf } from "./movement.ts";
import { lengthOf, storyAt, tableAround } from "./places.ts";
import { type CellSelection, isEmpty, rangesOf, type TextSelection } from "./selection.ts";
import { paragraphsWithin, type Story, type TableBlock } from "./stories.ts";
import { readTableFloat } from "./table-float.ts";
import { textCell } from "./table-grid.ts";
import { pointOnPage, pointWithin, type Turn } from "./turn.ts";

/** A point on a page, in points from its top-left corner. */
export interface PagePoint {
	/** The place of the page, from 0. */
	readonly page: number;
	readonly x: number;
	readonly y: number;
}

/** A part of a page that selected text covers, or that the cursor stands in. */
export interface PageArea {
	readonly page: number;
	readonly left: number;
	readonly top: number;
	readonly width: number;
	readonly height: number;
	/** How it is turned from there with the text it is in. */
	readonly turn?: Turn | undefined;
}

/** The width that a selected paragraph's mark shows. */
const MARK_WIDTH = 4;

function distance(value: number, from: number, to: number): number {
	return Math.max(0, from - value, value - to);
}

/** Whether a point is on the drop cap of a line, which reaches below that. */
function isOnDropCap({ box, left, top, turn }: PlacedLine, point: PagePoint): boolean {
	const { segments, baseline } = box.line;
	const { x, y } = pointWithin(point, turn);
	return segments.some(
		(each) =>
			each.isDropped &&
			distance(x, left + each.left, left + each.left + each.width) === 0 &&
			distance(y, top, top + baseline - each.shift) === 0,
	);
}

/** The line nearest to a point: down the page first, then across it. */
function nearestLine(lines: readonly PlacedLine[], point: PagePoint): PlacedLine | undefined {
	const dropped = lines.find((line) => isOnDropCap(line, point));
	if (dropped !== undefined) return dropped;
	const measured = lines.map((line) => {
		const { left, width } = line.box.line;
		const { x, y } = pointWithin(point, line.turn);
		return {
			line,
			down: distance(y, line.top, line.top + line.box.height),
			across: distance(x, line.left + left, line.left + left + width),
		};
	});
	const sorted = measured.sort((a, b) => a.down - b.down || a.across - b.across);
	return sorted[0]?.line;
}

function placeInLine(placed: PlacedLine, point: PagePoint): PressPlace {
	const { block, line } = placed.box;
	const { x } = pointWithin(point, placed.turn);
	const offset = Math.min(xToOffset(line, x - placed.left), lineEnd(placed));
	return {
		in: block.story.where,
		paragraph: block.number,
		offset: Math.max(line.start, offset),
	};
}

/** The place before the character under a point, given the place nearest to it, or undefined where the point is on no character. */
export function characterUnder(
	layout: Layout,
	place: PressPlace,
	point: PagePoint,
): PressPlace | undefined {
	const placed = lineAt(layout, place);
	if (placed === undefined) return undefined;
	const { line } = placed.box;
	const at = pointWithin(point, placed.turn).x - placed.left;
	if (line.isRightToLeft) {
		const under = characterAt(line, at);
		return under === undefined ? undefined : { ...place, offset: under };
	}
	const offset = offsetToX(line, place.offset) > at ? place.offset - 1 : place.offset;
	const isOver = offset >= line.start && offset < line.end && at < offsetToX(line, offset + 1);
	return isOver ? { ...place, offset } : undefined;
}

/** The place in an object's text at a point, or undefined where the object has no text. */
export function placeInObject(
	object: Pick<PlacedObject, "lines">,
	point: PagePoint,
): PressPlace | undefined {
	const { lines } = object;
	const over = lines.filter(({ top, box, turn }) => {
		return distance(pointWithin(point, turn).y, top, top + box.height) === 0;
	});
	const line = nearestLine(over, point);
	return line && placeInLine(line, point);
}

/** Whether a point is above the room that its page has for the text, where the header is, or below it, where the footer is. A view that shows no pages has neither. */
export function headerSideAt(layout: Layout, { page, y }: PagePoint): HeaderSide | undefined {
	if (layout.frame !== undefined) return undefined;
	const { top = 0, bottom = 0 } = layout.pages[page] ?? {};
	if (y < top) return "header";
	return y > bottom ? "footer" : undefined;
}

/** The lines and cells of a header or footer of a page, or of its body and notes. */
function shownText(page: LaidPage | undefined, text: "body" | HeaderSide) {
	if (page === undefined) return { lines: [], cells: [] };
	if (text !== "body") return page[text];
	const texts = [page.body, ...page.notes];
	return {
		lines: texts.flatMap(({ lines }) => lines),
		cells: texts.flatMap(({ cells }) => cells),
	};
}

/** The text of the merged cell that a cell goes on, or undefined for one with a text of its own. */
function continuedText({ table, row, column }: PlacedCell): Story | undefined {
	const isContinued = table.rows[row - 1]?.cells[column - 1]?.continues ?? false;
	return isContinued ? cellWithText(table, row, column)?.cell.story : undefined;
}

/** The place in a text nearest to a point, among those of its lines that a page shows, or else its end. */
function placeInText(
	{ where, paragraphs }: Story,
	lines: readonly PlacedLine[],
	point: PagePoint,
): PressPlace | undefined {
	const own = lines.filter(({ box }) => paragraphs.includes(box.block));
	const line = nearestLine(own, point);
	const last = paragraphs.at(-1);
	if (line !== undefined) return placeInLine(line, point);
	return last && { in: where, paragraph: last.number, offset: lengthOf(last) };
}

/** Whether a point of the page is on a cell. */
function isOnCell({ left, top, height, frame, turn }: PlacedCell, point: PagePoint): boolean {
	const { x, y } = pointWithin(point, turn);
	return distance(x, left, left + frame.width) === 0 && distance(y, top, top + height) === 0;
}

/** Whether a line starts in a cell. */
function startsIn({ page, left, top, turn }: PlacedLine, cell: PlacedCell): boolean {
	return isOnCell(cell, pointOnPage({ page, x: left, y: top }, turn));
}

/** The place in a text of a page nearest to a point: in the cell under it, or else in any line. */
export function placeAtPoint(
	layout: Layout,
	point: PagePoint,
	text: "body" | HeaderSide,
): PressPlace | undefined {
	const { lines, cells } = shownText(layout.pages[point.page], text);
	const cell = cells.findLast((each) => isOnCell(each, point));
	const continued = cell && continuedText(cell);
	if (continued !== undefined) return placeInText(continued, lines, point);
	const inCell = lines.filter((line) => cell !== undefined && startsIn(line, cell));
	const line = nearestLine(inCell.length > 0 ? inCell : lines, point);
	return line && placeInLine(line, point);
}

/** The parts of a stretch of a line, from one distance to another, that are not beside or on an object which text goes round. */
function withoutGaps({ segments }: Line, [from, to]: Slot): Slot[] {
	const gaps = segments.filter(({ gap }) => gap > 0);
	const starts = [from, ...gaps.map(({ left }) => Math.max(from, left))];
	const ends = [...gaps.map(({ left, gap }) => Math.min(to, left - gap)), to];
	return starts
		.map((start, at) => [start, ends[at] ?? to] as const)
		.filter(([start, end]) => end > start);
}

/** The parts of a line that text between two places covers, and as much after it as `mark` is wide. */
function coveredSlots(line: Line, [from, to]: Slot, mark: number): Slot[] {
	if (!line.isRightToLeft)
		return withoutGaps(line, [offsetToX(line, from), offsetToX(line, to) + mark]);
	const areas = areasInLine(line, { start: from, end: to });
	const marks = mark === 0 ? [] : [{ left: markAfter(line, mark), width: mark }];
	return [...areas, ...marks].map(({ left, width }) => [left, left + width]);
}

/** The parts of a line that text from `start` to `end` covers, past the paragraph's mark without an end. */
function coveredAreas(placed: PlacedLine, start: number, end: number | undefined): PageArea[] {
	const { line, height } = placed.box;
	const { page, top, turn } = placed;
	const from = Math.max(line.start, start);
	const to = Math.min(line.end, end ?? line.end);
	const mark = end === undefined && line.ended === "paragraph" ? MARK_WIDTH : 0;
	if (from > to || (from === to && mark === 0)) return [];
	return coveredSlots(line, [from, to], mark).map(([left, right]) => {
		return { page, left: placed.left + left, top, width: right - left, height, turn };
	});
}

/** The parts of the pages that the selected text covers. */
export function selectedAreas(layout: Layout, selected: TextSelection): PageArea[] {
	if (isEmpty(selected)) return [];
	return rangesOf(selected).flatMap((range) => rangeAreas(layout, range));
}

/** The parts of the pages that a range of the text covers. */
function rangeAreas(layout: Layout, range: PressRange): PageArea[] {
	const { blocks, paragraphs } = storyAt(layout.document, range.in);
	const first = paragraphs[range.paragraph - 1];
	const last = paragraphs[range.to - 1];
	if (first === undefined || last === undefined) return [];
	const inside = blocks.slice(blocks.indexOf(first), blocks.indexOf(last) + 1);
	const covered = inside.flatMap((block) =>
		block.kind === "paragraph" ? [block] : paragraphsWithin({ ...block.story, blocks: [block] }),
	);
	return covered.flatMap((block) => {
		const start = block === first ? range.start : 0;
		const end = block === last ? range.end : undefined;
		return linesOf(layout, block).flatMap((line) => coveredAreas(line, start, end));
	});
}

/** Every cell that a page shows, those in the texts of its objects too. */
function cellsOnPage({ cells, objects }: LaidPage): PlacedCell[] {
	return [...cells, ...objects.flatMap((object) => object.cells)];
}

/** The parts of the pages that selected cells cover. */
export function cellAreas(layout: Layout, { cells, head }: CellSelection): PageArea[] {
	const table = tableAround(layout.document, head);
	// An edit reads the document anew, so the cells are told by their places and not as the same objects.
	const chosen = new Set(cells.map(({ row, column }) => `${row},${column}`));
	return layout.pages.flatMap((laid, page) =>
		cellsOnPage(laid)
			.filter((each) => each.table === table)
			.filter(({ row, column }) => {
				const cell = textCell(table, row, column);
				return cell !== undefined && chosen.has(`${cell.row},${cell.column}`);
			})
			.map(({ frame, left, top, height, turn }) => {
				return { page, left, top, width: frame.width, height, turn };
			}),
	);
}

/** How far above a table a point selects the column below it, in points. */
const COLUMN_EDGE = 5;

/** How far left of a table that text goes round a point selects the row beside it, in points. */
const ROW_EDGE = 8;

/** Whether a point across the page is left of a table, where it selects a row: anywhere there, unless text stands beside the table. */
function isBesideTable({ table, left }: PlacedCell, x: number): boolean {
	const hasTextBeside = readTableFloat(table) !== undefined;
	return x < left && (!hasTextBeside || x >= left - ROW_EDGE);
}

/** Where the pointer selects a whole row or column of a table. */
export interface TableEdge {
	readonly unit: "row" | "column";
	/** The first cell of the row or column. */
	readonly cell: PlacedCell;
}

/** The row right of a point, or the column just below it, of a table of the body. */
export function tableEdgeAt(layout: Layout, { page, x, y }: PagePoint): TableEdge | undefined {
	const cells = layout.pages[page]?.cells.filter(({ table }) => table.story.where === null) ?? [];
	const beside = cells.find(
		(cell) =>
			cell.column === 1 && isBesideTable(cell, x) && cell.top <= y && y < cell.top + cell.height,
	);
	if (beside !== undefined) return { unit: "row", cell: beside };
	const below = cells.find(
		({ row, left, top, frame }) =>
			row === 1 && top - COLUMN_EDGE <= y && y < top && left <= x && x < left + frame.width,
	);
	return below && { unit: "column", cell: below };
}

/** The cell of a table that is nearest to a point on its page. */
export function nearestCell(
	layout: Layout,
	table: TableBlock,
	{ page, x, y }: PagePoint,
): PlacedCell | undefined {
	const measured = (layout.pages[page]?.cells ?? [])
		.filter((cell) => cell.table === table)
		.map((cell) => {
			const across = distance(x, cell.left, cell.left + cell.frame.width);
			const down = distance(y, cell.top, cell.top + cell.height);
			return { cell, away: Math.hypot(across, down) };
		});
	return measured.sort((a, b) => a.away - b.away)[0]?.cell;
}

/** Where the cursor stands: as high as the text before it. */
export function cursorArea(layout: Layout, selected: TextSelection): PageArea | undefined {
	const place = { in: selected.in, ...selected.head };
	const placed = lineAt(layout, place);
	if (placed === undefined) return undefined;
	const { page, turn } = placed;
	const { line, height } = placed.box;
	const isBefore = ({ start, text, isDropped }: Segment) =>
		isDropped ? place.offset < start + text.length : start < place.offset;
	const segments = inTextOrder(line);
	const before =
		segments.findLast(isBefore) ??
		segments.find(({ start }) => start >= place.offset) ??
		segments.at(-1);
	const left = placed.left + offsetToX(line, place.offset);
	if (before === undefined || before.object?.drawing !== undefined) {
		return { page, left, top: placed.top, width: 0, height, turn };
	}
	const { ascent, descent } = before.face;
	const top = placed.top + line.baseline - before.shift - ascent * before.size;
	return { page, left, top, width: 0, height: (ascent + descent) * before.size, turn };
}

/** An object's place on its page, turned about its middle. */
export interface ObjectArea extends PageArea {
	readonly name: string;
	readonly rotation: number;
}

/** Where the objects with the names given stand. */
export function objectAreas(layout: Layout, names: readonly string[]): ObjectArea[] {
	return layout.objects
		.flatMap((placed) =>
			drawnObjects(placed).map(({ drawing, frame }) => {
				const { left, top, width, height, rotation } = frame;
				return { page: placed.page, name: drawing.name, left, top, width, height, rotation };
			}),
		)
		.filter(({ name }) => names.includes(name));
}
