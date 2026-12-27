import type { PressCellIn } from "@openware/tool-sdk/headless";
import { changeProperties } from "./change-paragraphs.ts";
import { selection } from "./document.ts";
import type { TableTarget } from "./edit-table.ts";
import type { Change } from "./edit-text.ts";
import { gridOf } from "./grid-cells.ts";
import { layOut } from "./layout.ts";
import { openDocument } from "./open-document.ts";
import { type OfficePackage, withPart } from "./package.ts";
import { withProperty } from "./properties.ts";
import type { Selection } from "./selection.ts";
import {
	keepingSelection,
	type LaidOutTable,
	layoutOf,
	widthWriter,
	withRowHeights,
} from "./size-table.ts";
import { currentLayout } from "./state.ts";
import { type ParagraphBlock, replaceBlocks, type TableBlock } from "./stories.ts";
import { readTableFloat, withPagePlace } from "./table-float.ts";
import type { TableFrame } from "./table-frame.ts";
import { LEAST_WIDTH, MOST_WIDTH } from "./table-limits.ts";
import { sumOf, withColumnWidths } from "./table-parts.ts";
import { scaledWidths } from "./table-widths.ts";
import { pointsFromTwips, twipsOf } from "./units.ts";
import { element, type XmlElement } from "./xml.ts";

// What dragging a table's handles and borders does to it. Columns are measured in twips here, as files write them.

/** Where a table is dragged to: the place of the page from 0, and its corner there in points. */
export interface DraggedPlace {
	readonly page: number;
	readonly left: number;
	readonly top: number;
}

/** The size that a table is dragged to in points, each side undefined for one that stays. */
export interface DraggedSize {
	readonly width: number | undefined;
	readonly height: number | undefined;
	/** Whether a side that is left out follows the other. */
	readonly keepsRatio: boolean;
}

/** How far a border of a table is dragged, in points. */
export interface DraggedBorder {
	/** How many columns are left of it, or rows above it. */
	readonly index: number;
	readonly by: number;
	/** Whether the column right of it keeps its width. */
	readonly alone: boolean;
}

/** How often a table is anchored anew until it stands on the page that it is dropped on. */
const MOST_TRIES = 4;

/** The most that a column is wide, as files write it. */
const MOST_TWIPS = twipsOf(MOST_WIDTH);

function clamp(value: number, least: number, most: number): number {
	return Math.min(most, Math.max(least, value));
}

// Moving

/** The first paragraph of the body itself that starts on a page. */
function firstStarting(layout: ReturnType<typeof layOut>, page: number) {
	const line = layout.pages[page]?.body.lines.find(({ box }) => {
		return box.line.start === 0 && box.block.story.where === null;
	});
	return line?.box.block;
}

/** The selection once the table it is in has another number. */
function renumbered(selected: Selection, table: TableBlock, number: number): Selection {
	const moved = (where: PressCellIn): PressCellIn => {
		const around = where.in ?? null;
		if (around === null) return where.table === table.number ? { ...where, table: number } : where;
		return "table" in around ? { ...where, in: moved(around) } : where;
	};
	if (selected.kind === "cells") {
		const { cells, anchor, head } = selected;
		return { ...selected, cells: cells.map(moved), anchor: moved(anchor), head: moved(head) };
	}
	const isInTable = selected.kind === "text" && selected.in !== null && "table" in selected.in;
	return isInTable ? { ...selected, in: moved(selected.in) } : selected;
}

/** What stays where a table is taken away: a paragraph where it kept two others apart, which would be one. */
function leftBehind({ story, element: own }: TableBlock): XmlElement[] {
	const at = story.blocks.findIndex((block) => block.element === own);
	const isBetween = [at - 1, at + 1].every((beside) => story.blocks[beside]?.kind === "table");
	return isBetween ? [element("w:p")] : [];
}

/** The change that puts a table right before a paragraph of its text. */
function tableBefore(
	{ document, table }: TableTarget,
	changed: XmlElement,
	paragraph: ParagraphBlock,
): Change {
	const { story } = table;
	const { blocks } = story;
	const root = replaceBlocks(
		story,
		new Map([
			[table.element, leftBehind(table)],
			[paragraph.element, [changed, paragraph.element]],
		]),
	);
	const at = blocks.findIndex((block) => block.element === paragraph.element);
	const before = blocks.slice(0, at).filter((block) => block.kind === "table" && block !== table);
	return {
		pack: withPart(document.pack, story.part, root),
		selection: renumbered(selection(), table, before.length + 1),
	};
}

/** The change that has a table of the body, moved out of the text already, stand on a page: it is anchored to a paragraph there. */
function onPage(target: TableTarget, changed: XmlElement, page: number): Change {
	let change = keepingSelection(target, changed);
	for (let tries = 0; tries < MOST_TRIES; tries += 1) {
		const layout = layoutWith(change.pack);
		const placed = [...layout.tables].find(([{ element: own }]) => own === changed)?.[1];
		const paragraph = placed?.page === page ? undefined : firstStarting(layout, page);
		if (paragraph === undefined) return change;
		change = tableBefore(target, changed, paragraph);
	}
	return change;
}

function layoutWith(pack: OfficePackage) {
	return layOut(openDocument(pack), currentLayout().showsMarks);
}

/** Takes a table out of the text, which then goes round it, and puts its corner at a place of a page. */
export function tableMoved(target: TableTarget, { page, left, top }: DraggedPlace): Change {
	const { table } = target;
	const changed = changeProperties(
		table.element,
		(own) => withPagePlace(own, { left, top }),
		"w:tblPr",
	);
	return table.story.where === null
		? onPage(target, changed, page)
		: keepingSelection(target, changed);
}

// Sizing

/** The least width of each column, which is that of the margins of its cells. */
function leastWidths(table: TableBlock, { rows, columns }: TableFrame): number[] {
	const least = columns.map(() => twipsOf(LEAST_WIDTH));
	for (const [row, cells] of gridOf(table).entries()) {
		for (const [at, { left, right }] of cells.entries()) {
			const margins = rows[row]?.cells[at]?.margins;
			if (margins === undefined || left !== right) continue;
			least[left] = Math.max(least[left] ?? 0, twipsOf(margins.left + margins.right));
		}
	}
	return least;
}

/** The w:tblPr of a table whose left edge moves by some points, and then stays there however wide the table is. */
function withLeftMoved({ table }: TableTarget, laid: LaidOutTable, by: number) {
	return (own: XmlElement): XmlElement => {
		const { frame, left } = laid;
		if (readTableFloat(table) !== undefined) return withPagePlace(own, { left: left + by });
		const indent = element("w:tblInd", { "w:w": twipsOf(frame.left + by), "w:type": "dxa" });
		return withProperty(withProperty(own, element("w:jc", { "w:val": "left" })), indent);
	};
}

/** A table with other widths of its columns, its left edge moved by some points. */
function withWidths(target: TableTarget, whole: XmlElement, widths: readonly number[], by = 0) {
	const laid = layoutOf(target);
	const isAligned = laid.frame.isAligned || readTableFloat(target.table)?.horizontal.align;
	const sized = withColumnWidths(whole, widths, widthWriter("fixed"));
	if (by === 0 && !isAligned) return sized;
	return changeProperties(sized, withLeftMoved(target, laid, by), "w:tblPr");
}

/** The width of a table's columns once they are `scale` times as wide together, none narrower than its margins. */
function scaledColumns(table: TableBlock, frame: TableFrame, scale: number): number[] {
	const least = leastWidths(table, frame);
	const scaled = scaledWidths(frame.columns, twipsOf(frame.width * scale));
	return scaled.map((width, at) => clamp(width, least[at] ?? 0, MOST_TWIPS));
}

/** How many times as wide and as high a table gets, undefined for a side that stays. */
function scalesOf({ frame, heights }: LaidOutTable, size: DraggedSize) {
	const height = sumOf(heights.map((row) => row.height));
	const across = size.width === undefined ? undefined : size.width / frame.width;
	const down = size.height === undefined || height === 0 ? undefined : size.height / height;
	if (!size.keepsRatio) return { across, down };
	const both = across ?? down;
	return { across: both, down: both };
}

/** Makes the columns and rows of a table larger or smaller in proportion. Its top-left corner stays. */
export function tableSized(target: TableTarget, size: DraggedSize): Change {
	const { table } = target;
	const laid = layoutOf(target);
	const { across, down } = scalesOf(laid, size);
	const tall =
		down === undefined
			? table.element
			: withRowHeights(table, (row) => {
					const height = (laid.heights[row]?.height ?? 0) * down;
					return twipsOf(Math.min(MOST_WIDTH, height));
				});
	if (across === undefined) return keepingSelection(target, tall);
	const widths = scaledColumns(table, laid.frame, across);
	return keepingSelection(target, withWidths(target, tall, widths));
}

// Borders

/** The columns left and right of a border whose widths change with it, by their places from 0: past the table's edges there is none. */
function columnsBeside({ index, alone }: DraggedBorder, count: number) {
	const isAlone = index === count || (alone && index > 0);
	return { left: index === 0 ? undefined : index - 1, right: isAlone ? undefined : index };
}

/** The widths of a table's columns once a border between them is dragged, none narrower than its cells' margins. */
export function draggedColumns(
	table: TableBlock,
	frame: TableFrame,
	border: DraggedBorder,
): number[] {
	const widths = frame.columns.map(twipsOf);
	const least = leastWidths(table, frame);
	const { left, right } = columnsBeside(border, widths.length);
	/** How far a column can get narrower and wider, which nothing limits where there is none. */
	const roomOf = (column: number | undefined) => {
		const width = column === undefined ? undefined : widths[column];
		if (column === undefined || width === undefined) return { less: MOST_TWIPS, more: MOST_TWIPS };
		const less = Math.max(0, width - (least[column] ?? 0));
		return { less, more: Math.max(0, MOST_TWIPS - width) };
	};
	const [before, after] = [roomOf(left), roomOf(right)];
	const back = Math.min(before.less, after.more);
	const moved = clamp(twipsOf(border.by), -back, Math.min(before.more, after.less));
	return widths.map((width, column) => {
		if (column === left) return width + moved;
		return column === right ? width - moved : width;
	});
}

/** Moves the border right of a number of columns, or with none the table's left edge. */
export function columnBorderMoved(target: TableTarget, border: DraggedBorder): Change {
	const { table } = target;
	const { frame } = layoutOf(target);
	const widths = draggedColumns(table, frame, border);
	const [first = 0] = frame.columns;
	const by = border.index === 0 ? first - pointsFromTwips(widths[0] ?? 0) : 0;
	return keepingSelection(target, withWidths(target, table.element, widths, by));
}

/** The height that a row gets whose bottom border is dragged, 0 leaving it to its text. */
export function draggedHeight(height: number, by: number): number {
	return clamp(height + by, 0, MOST_WIDTH);
}

/** Moves the bottom border of a row, which is then at least as high as that makes it. */
export function rowBorderMoved(target: TableTarget, { index, by }: DraggedBorder): Change {
	const { height = 0 } = layoutOf(target).heights[index - 1] ?? {};
	const twips = twipsOf(draggedHeight(height, by));
	const changed = withRowHeights(target.table, (row) => (row === index - 1 ? twips : undefined));
	return keepingSelection(target, changed);
}

/** How wide a column has to be for the text of its cells to need no more lines, up to the room its table has. */
export function fittedWidth(
	table: TableBlock,
	frame: TableFrame,
	column: number,
	cellWidth: (cell: TableBlock["rows"][number]["cells"][number]) => number,
): number {
	const wanted = gridOf(table).flatMap((cells, row) =>
		cells.map(({ cell, left, right }, at) => {
			const margins = frame.rows[row]?.cells[at]?.margins;
			const isOwn = left === column && right === column && !cell.continues;
			return isOwn && margins ? margins.left + margins.right + cellWidth(cell) : 0;
		}),
	);
	return Math.min(frame.room, Math.max(LEAST_WIDTH, ...wanted));
}
