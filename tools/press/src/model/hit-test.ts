import type { PressPlace } from "@openware/tool-sdk/headless";
import type { Drawing } from "./drawing.ts";
import type { Layout, PlacedLine, PlacedObject } from "./layout.ts";
import { offsetToX, xToOffset } from "./lines.ts";
import { lineAt, lineEnd } from "./movement.ts";
import { storyAt } from "./places.ts";
import { isEmpty, rangeOf, type TextSelection } from "./selection.ts";
import { paragraphsWithin } from "./stories.ts";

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

/** The place in an object's text at a point, or undefined where the object has no text. */
export function placeInObject(object: PlacedObject, point: PagePoint): PressPlace | undefined {
	const { lines } = object;
	const isOver = lines.some(({ top, box }) => distance(point.y, top, top + box.height) === 0);
	const line = isOver ? nearestLine(lines, point) : undefined;
	return line && placeInLine(line, point.x);
}

/** The place in the body's text nearest to a point: in the cell under it, or else in any line. */
export function placeAtPoint(layout: Layout, point: PagePoint): PressPlace | undefined {
	const page = layout.pages[point.page];
	const lines = page?.lines.slice(0, page.bodyLines) ?? [];
	const cell = page?.cells.findLast(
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

/** The part of a line that text from `start` to `end` covers, past the paragraph's mark without an end. */
function coveredArea(placed: PlacedLine, start: number, end: number | undefined) {
	const { line, height } = placed.box;
	const { page, top } = placed;
	const from = Math.max(line.start, start);
	const to = Math.min(line.end, end ?? line.end);
	const mark = end === undefined && line.ended === "paragraph" ? MARK_WIDTH : 0;
	if (from > to || (from === to && mark === 0)) return undefined;
	const left = offsetToX(line, from);
	return { page, left: placed.left + left, top, width: offsetToX(line, to) - left + mark, height };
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
		const lines = layout.lines.get(block) ?? [];
		return lines.flatMap((line) => coveredArea(line, start, end) ?? []);
	});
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
