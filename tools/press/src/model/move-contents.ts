import { emptyParagraph } from "./edit-cells.ts";
import { gridOf } from "./grid-cells.ts";
import type { TableBlock, TableCell } from "./stories.ts";
import type { GridArea } from "./table-grid.ts";
import { changeRows, rowWith } from "./table-parts.ts";
import { childElements, childrenNamed, withChildren, type XmlElement } from "./xml.ts";

/** Which cell each cell of a column gets its contents from, or undefined to be empty: `count` cells from `at` on are chosen. */
type Move = (
	cells: readonly TableCell[],
	at: number,
	count: number,
) => readonly (TableCell | undefined)[];

/** A cell that holds what another one held, or nothing. */
export function withContentOf(cell: TableCell, source: TableCell | undefined): XmlElement {
	const content =
		source === undefined
			? [emptyParagraph(cell.story)]
			: childElements(source.element).filter(({ name }) => name !== "w:tcPr");
	return withChildren(cell.element, [...childrenNamed(cell.element, "w:tcPr"), ...content]);
}

/** Moves what cells hold up or down the columns of an area, each cell keeping its own formatting. */
export function moveContents(table: TableBlock, area: GridArea, move: Move): XmlElement {
	const texts = gridOf(table).flatMap((cells, row) =>
		cells.filter(({ cell }) => !cell.continues).map((each) => ({ ...each, row })),
	);
	const chosen = texts.filter(({ left, right, row }) => {
		const isAcross = left <= area.right && right >= area.left;
		return isAcross && row >= area.top && row <= area.bottom;
	});
	const changes = new Map<XmlElement, readonly XmlElement[]>();
	for (const [column, own] of Map.groupBy(chosen, ({ left }) => left)) {
		const cells = texts.filter(({ left }) => left === column);
		const at = cells.findIndex(({ row }) => row >= area.top);
		const all = cells.map(({ cell }) => cell);
		const sources = move(all, at, own.length);
		for (const [index, cell] of all.entries()) {
			changes.set(cell.element, [withContentOf(cell, sources[index])]);
		}
	}
	return changeRows(table, (row) => rowWith(row, changes));
}
