import type { ColumnWidth } from "./equal-columns.ts";

/** Columns with the last one as wide as the others leave of `room`, less than nothing where they take more. */
export function fittedColumns(columns: readonly ColumnWidth[], room: number): ColumnWidth[] {
	const others = columns.slice(0, -1);
	const taken = others.reduce((sum, { width, spacing }) => sum + width + spacing, 0);
	return [...others, { width: room - taken, spacing: 0 }];
}
