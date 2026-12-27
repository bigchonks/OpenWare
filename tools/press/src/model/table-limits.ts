import { t } from "../text.ts";

/** The most columns and rows that a table has, as in other word processors. */
export const MOST_COLUMNS = 63;
export const MOST_ROWS = 32_767;

/** The least and the most points that a column is wide, and those lengths in centimetres as Press gives them. */
export const LEAST_WIDTH = 0.7;
export const MOST_WIDTH = 1584;
export const SHOWN_WIDTHS = { least: 0.02, most: 55.87 };

/** The most cells a command makes a table of, so that the largest numbers of columns and rows together cannot fill the memory. */
export const MOST_CELLS = 200_000;

/** Checks that a table can have a number of columns or rows. */
export function checkCount(count: number, most: number): void {
	if (count > most) throw new Error(t("problem.number-between", { least: 1, most }));
}

/** Checks that a table can be as large as a command makes it. */
export function checkSize(rows: number, columns: number): void {
	checkCount(columns, MOST_COLUMNS);
	checkCount(rows, MOST_ROWS);
	if (rows * columns > MOST_CELLS) {
		throw new Error(t("problem.most-cells", { most: MOST_CELLS }));
	}
}

/** The whole number from 1 to `most` that an argument holds, or `usual` when it is left out. */
export function countArgument(value: unknown, usual: number, most: number): number {
	if (value === undefined) return usual;
	const isCount = typeof value === "number" && Number.isInteger(value);
	if (isCount && value >= 1 && value <= most) return value;
	throw new Error(t("problem.number-between", { least: 1, most }));
}
