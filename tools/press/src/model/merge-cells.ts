import { emptyParagraph } from "./edit-cells.ts";
import type { GridCell } from "./grid-cells.ts";
import { rowCellsIn } from "./insert-cells.ts";
import { lengthOf } from "./places.ts";
import type { Block, TableBlock, TableCell, TableRow } from "./stories.ts";
import { areaOfCells, type GridArea, selectedArea } from "./table-grid.ts";
import {
	changeRows,
	type Merge,
	rowWith,
	withColumnsBefore,
	withMerge,
	withSpan,
} from "./table-parts.ts";
import { childElements, childrenNamed, withChildren, type XmlElement } from "./xml.ts";

/** An area made larger until no cell reaches out of it, as merged cells beside it can. */
export function wholeCellsArea(table: TableBlock, area: GridArea): GridArea {
	const size = ({ top, bottom, left, right }: GridArea) => bottom - top + right - left;
	let whole = area;
	for (;;) {
		const selected = selectedArea(table, whole);
		const around = selected && areaOfCells(table, selected.cells);
		if (around === undefined || size(around) <= size(whole)) return whole;
		whole = around;
	}
}

/** Whether an element is, or has anywhere in it, a drawing that takes no room in the text. */
function hasDrawing(parent: XmlElement): boolean {
	return parent.name === "w:drawing" || childElements(parent).some(hasDrawing);
}

function holdsSomething(block: Block): boolean {
	return block.kind === "table" || lengthOf(block) > 0 || hasDrawing(block.element);
}

/** What a cell holds, without its settings. */
function contentOf({ element: cell }: TableCell): XmlElement[] {
	return childElements(cell).filter(({ name }) => name !== "w:tcPr");
}

/** What the merged cell holds: all that the cells with something in them do, or else what the first one does. */
function mergedContent(chosen: readonly GridCell[]): XmlElement[] {
	const cells = chosen.map(({ cell }) => cell).filter(({ continues }) => !continues);
	const filled = cells.filter(({ story }) => story.blocks.some(holdsSomething));
	return (filled.length === 0 ? cells.slice(0, 1) : filled).flatMap(contentOf);
}

/** A row in which one cell takes the place of some that are beside each other. */
function mergedRow(row: TableRow, chosen: readonly GridCell[], merged: XmlElement): XmlElement[] {
	const [first, ...others] = chosen.map(({ cell }) => cell.element);
	if (first === undefined) return [row.element];
	const gone = others.map((cell) => [cell, []] as const);
	return rowWith(row, new Map<XmlElement, readonly XmlElement[]>([[first, [merged]], ...gone]));
}

/** What the cell of a row is of the merged one. */
function mergeIn({ top, bottom }: GridArea, row: number): Merge {
	if (top === bottom) return undefined;
	return row === top ? "restart" : "continue";
}

/** Makes one cell of those in an area, which no cell reaches out of. It holds what they did, row by row. */
export function mergeCells(table: TableBlock, area: GridArea): XmlElement {
	const chosenIn = (row: number) => rowCellsIn(table, area, row);
	const content = mergedContent(table.rows.flatMap((_, row) => chosenIn(row)));
	return changeRows(table, (row, index) => {
		const chosen = chosenIn(index);
		const [first] = chosen;
		if (first === undefined) return [row.element];
		const { cell, left } = first;
		const own = index === area.top ? content : [emptyParagraph(cell.story)];
		const filled = withChildren(cell.element, [...childrenNamed(cell.element, "w:tcPr"), ...own]);
		const wide = withSpan(filled, area.right - area.left + 1);
		const changed = mergedRow(row, chosen, withMerge(wide, mergeIn(area, index)));
		return left === area.left ? changed : changed.map((each) => withColumnsBefore(each, area.left));
	});
}
