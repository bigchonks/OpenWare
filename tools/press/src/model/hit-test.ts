import type { PressPlace } from "@openware/tool-sdk/headless";
import type { Drawing } from "./drawing.ts";
import type { HeaderSide } from "./header-place.ts";
import type { LaidPage, Layout, PlacedCell, PlacedLine, PlacedObject } from "./layout.ts";
import { type Line, offsetToX, type Slot, xToOffset } from "./lines.ts";
import { lineAt, lineEnd, linesOf } from "./movement.ts";
import { storyAt, tableAround } from "./places.ts";
import { type CellSelection, isEmpty, rangeOf, type TextSelection } from "./selection.ts";
import { paragraphsWithin, type TableBlock } from "./stories.ts";
import { textCell } from "./table-grid.ts";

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
}

/** The width that a selected paragraph's mark shows. */
const MARK_WIDTH = 4;

function distance(value: number, from: number, to: number): number {
	return Math.max(0, from - value, value - to);
}

/** The line nearest to a point: down the page first, then across it. */
function nearestLine(lines: readonly PlacedLine[], { x, y }: PagePoint): PlacedLine | undefined {
	const measured = lines.map((line) => {
		const { left, width } = line.box.line;
		return {
			line,
			down: distance(y, line.top, line.top + line.box.height),
			across: distance(x, line.left + left, line.left + left + width),
		};
	});
	const sorted = measured.sort((a, b) => a.down - b.down || a.across - b.across);
	return sorted[0]?.line;
}

function placeInLine(placed: PlacedLine, x: number): PressPlace {
	const { block, line } = placed.box;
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
	{ x }: PagePoint,
): PressPlace | undefined {
	const placed = lineAt(layout, place);
	if (placed === undefined) return undefined;
	const { line } = placed.box;
	const at = x - placed.left;
	const offset = offsetToX(line, place.offset) > at ? place.offset - 1 : place.offset;
	const isOver = offset >= line.start && offset < line.end && at < offsetToX(line, offset + 1);
	return isOver ? { ...place, offset } : undefined;
}

/** The place in an object's text at a point, or undefined where the object has no text. */
export function placeInObject(object: PlacedObject, point: PagePoint): PressPlace | undefined {
	const { lines } = object;
	const isOver = lines.some(({ top, box }) => distance(point.y, top, top + box.height) === 0);
	const line = isOver ? nearestLine(lines, point) : undefined;
	return line && placeInLine(line, point.x);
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

/** The place in a text of a page nearest to a point: in the cell under it, or else in any line. */
export function placeAtPoint(
	layout: Layout,
	point: PagePoint,
	text: "body" | HeaderSide,
): PressPlace | undefined {
	const { lines, cells } = shownText(layout.pages[point.page], text);
	const cell = cells.findLast(
		({ left, top, height, frame }) =>
			distance(point.x, left, left + frame.width) === 0 &&
			distance(point.y, top, top + height) === 0,
	);
	const inCell = lines.filter(
		({ left, top }) =>
			cell !== undefined &&
			distance(left, cell.left, cell.left + cell.frame.width) === 0 &&
			distance(top, cell.top, cell.top + cell.height) === 0,
	);
	const line = nearestLine(inCell.length > 0 ? inCell : lines, point);
	return line && placeInLine(line, point.x);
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

/** The parts of a line that text from `start` to `end` covers, past the paragraph's mark without an end. */
function coveredAreas(placed: PlacedLine, start: number, end: number | undefined): PageArea[] {
	const { line, height } = placed.box;
	const { page, top } = placed;
	const from = Math.max(line.start, start);
	const to = Math.min(line.end, end ?? line.end);
	const mark = end === undefined && line.ended === "paragraph" ? MARK_WIDTH : 0;
	if (from > to || (from === to && mark === 0)) return [];
	const stretch = [offsetToX(line, from), offsetToX(line, to) + mark] as const;
	return withoutGaps(line, stretch).map(([left, right]) => {
		return { page, left: placed.left + left, top, width: right - left, height };
	});
}

/** The parts of the pages that the selected text covers. */
export function selectedAreas(layout: Layout, selected: TextSelection): PageArea[] {
	if (isEmpty(selected)) return [];
	const range = rangeOf(selected);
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
			.map(({ frame, left, top, height }) => ({ page, left, top, width: frame.width, height })),
	);
}

/** How far above a table a point selects the column below it, in points. */
const COLUMN_EDGE = 5;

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
		({ column, left, top, height }) => column === 1 && x < left && top <= y && y < top + height,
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
	const { line } = placed.box;
	const before = line.segments.findLast((each) => each.start < place.offset) ?? line.segments[0];
	const left = placed.left + offsetToX(line, place.offset);
	if (before === undefined || before.object?.drawing !== undefined) {
		return { page: placed.page, left, top: placed.top, width: 0, height: placed.box.height };
	}
	const { ascent, descent } = before.face;
	const top = placed.top + line.baseline - before.shift - ascent * before.size;
	return { page: placed.page, left, top, width: 0, height: (ascent + descent) * before.size };
}

/** An object's place on its page, turned about its middle. */
export interface ObjectArea extends PageArea {
	readonly name: string;
	readonly rotation: number;
}

/** The places of a drawing and of those inside it, the drawing's corner being at `corner`. */
function areasWithin(
	drawing: Drawing,
	corner: Pick<PageArea, "page" | "left" | "top">,
): ObjectArea[] {
	const { name, rotation, width, height, children } = drawing;
	const inside = children.flatMap((child) =>
		areasWithin(child, {
			page: corner.page,
			left: corner.left + child.left - drawing.left,
			top: corner.top + child.top - drawing.top,
		}),
	);
	return [{ ...corner, name, rotation, width, height }, ...inside];
}

/** Where the objects with the names given stand. */
export function objectAreas(layout: Layout, names: readonly string[]): ObjectArea[] {
	return layout.objects
		.flatMap(({ drawing, page, left, top }) => areasWithin(drawing, { page, left, top }))
		.filter(({ name }) => names.includes(name));
}
