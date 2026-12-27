import { expect, test } from "vitest";
import { type CellStyle, styleParts } from "./table-style-parts.ts";

const ALL = {
	headerRow: true,
	totalRow: true,
	bandedRows: true,
	firstColumn: true,
	lastColumn: true,
	bandedColumns: true,
};

/** The names of the parts of a style that a cell of a table of four columns and rows is in, from 0. */
function partsAt(row: number, column: number, more: Partial<CellStyle["options"]> = {}, rows = 1) {
	const cell = {
		id: "Style",
		options: { ...ALL, ...more },
		row,
		rows: 4,
		left: column,
		right: column + 1,
		columns: 4,
	};
	return styleParts(cell, { rows, columns: 1 }).map(({ name }) => name);
}

test("Puts a corner after the row and the column that it is in", () => {
	const corner = partsAt(0, 0);
	expect(corner.at(-1)).toBe("nwCell");
	expect(corner.indexOf("firstRow")).toBeLessThan(corner.indexOf("firstCol"));
	expect(partsAt(3, 3).at(-1)).toBe("seCell");
	expect(partsAt(0, 0, { firstColumn: false })).not.toContain("nwCell");
});

test("Starts the bands after the header row, in rows as many as the style tells", () => {
	expect(partsAt(1, 1)).toContain("band1Horz");
	expect(partsAt(2, 1)).toContain("band2Horz");
	expect(partsAt(2, 1, {}, 2)).toContain("band1Horz");
	expect(partsAt(0, 1, { headerRow: false })).toContain("band1Horz");
	expect(partsAt(1, 1, { bandedRows: false })).not.toContain("band1Horz");
});
