import type { PressCellIn } from "@openware/tool-sdk/headless";
import type { CellSide } from "./cell-sides.ts";
import { bottomRow, gridOf } from "./grid-cells.ts";
import type { TableBlock } from "./stories.ts";
import type { GridArea } from "./table-grid.ts";

/** A cell with all that it covers of the grid, and its row and its place in that, from 1. */
export type WholeCell = GridArea & Pick<PressCellIn, "row" | "column">;

/** The cells that a line along one side of a cell goes past, and the place of that cell among them. */
interface CellLine {
	readonly cells: readonly WholeCell[];
	readonly at: number;
}

/** The cells of a table, each merged one once. */
function wholeCells(table: TableBlock): WholeCell[] {
	const grid = gridOf(table);
	return grid.flatMap((cells, row) =>
		cells.flatMap(({ cell, left, right }, at) => {
			if (cell.continues) return [];
			const bottom = bottomRow(grid, row, left);
			return [{ row: row + 1, column: at + 1, top: row, bottom, left, right }];
		}),
	);
}

/** The cells whose sides make one line with a side of a cell, from left to right or from the top down. */
export function cellsAlong(
	table: TableBlock,
	{ row, column }: Pick<PressCellIn, "row" | "column">,
	side: CellSide,
): CellLine {
	const isLevel = side === "top" || side === "bottom";
	const [start, end] = isLevel ? (["left", "right"] as const) : (["top", "bottom"] as const);
	const all = wholeCells(table);
	const own = all.find((each) => each.row === row && each.column === column);
	if (own === undefined) throw new Error("The table has no such cell");
	const level = all
		.filter((each) => each[side] === own[side])
		.sort((one, other) => one[start] - other[start]);
	const at = level.indexOf(own);
	const isParted = (index: number) => level[index - 1]?.[end] !== (level[index]?.[start] ?? 0) - 1;
	let first = at;
	while (!isParted(first)) first -= 1;
	let last = at;
	while (last + 1 < level.length && !isParted(last + 1)) last += 1;
	return { cells: level.slice(first, last + 1), at: at - first };
}
