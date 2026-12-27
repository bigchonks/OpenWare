import type { PressTableOptions } from "@openware/tool-sdk/headless";
import type { Sides } from "./cell-sides.ts";

/** The style of a table, and where in the table a cell is, which tells the parts of the style that the cell shows. Rows and columns count from 0. */
export interface CellStyle {
	/** The style's id. */
	readonly id: string | undefined;
	readonly options: PressTableOptions;
	readonly row: number;
	/** How many rows the table has. */
	readonly rows: number;
	/** The first and the last column of the grid that the cell covers. */
	readonly left: number;
	readonly right: number;
	/** How many columns the table's grid has. */
	readonly columns: number;
}

/** How many rows and columns a band of a style is. */
export interface BandSizes {
	readonly rows: number;
	readonly columns: number;
}

/** The rows and columns that a part of a style covers. */
interface Region {
	readonly top: number;
	readonly bottom: number;
	readonly left: number;
	readonly right: number;
}

/** A part of a style that a cell shows. */
export interface StylePart {
	/** Its name, as a w:tblStylePr's w:type gives it. */
	readonly name: string;
	/** The edges of the part that the cell is at, where it has the part's outer borders. */
	readonly edges: Sides<boolean>;
}

/** The lines of a band, which are between the first and the last that bands cover. */
interface Band {
	readonly isOdd: boolean;
	readonly start: number;
	readonly end: number;
}

/** The band that the row or column `at` is in, or undefined for one outside the bands. */
function bandAt(at: number, size: number, [first, last]: readonly [number, number]) {
	if (at < first || at > last) return undefined;
	const index = Math.floor((at - first) / size);
	const start = first + index * size;
	return { isOdd: index % 2 === 0, start, end: Math.min(last, start + size - 1) } satisfies Band;
}

function wholeTable({ rows, columns }: CellStyle): Region {
	return { top: 0, bottom: rows - 1, left: 0, right: columns - 1 };
}

/** The bands of columns and of rows that a cell is in, each with its name. */
function bandsOf(cell: CellStyle, sizes: BandSizes): [string, Region][] {
	const { options, row, left, rows, columns } = cell;
	const { headerRow, totalRow, firstColumn, lastColumn } = options;
	const whole = wholeTable(cell);
	const bands: [string, Region][] = [];
	const lastBanded = columns - (lastColumn ? 2 : 1);
	const across = bandAt(left, sizes.columns, [firstColumn ? 1 : 0, lastBanded]);
	if (options.bandedColumns && across !== undefined) {
		const region = { ...whole, left: across.start, right: across.end };
		bands.push([across.isOdd ? "band1Vert" : "band2Vert", region]);
	}
	const down = bandAt(row, sizes.rows, [headerRow ? 1 : 0, rows - (totalRow ? 2 : 1)]);
	if (options.bandedRows && down !== undefined) {
		const region = { ...whole, top: down.start, bottom: down.end };
		bands.push([down.isOdd ? "band1Horz" : "band2Horz", region]);
	}
	return bands;
}

/** The row and the column that a style draws apart which a cell is in, and the corner where they meet. */
function endsOf(cell: CellStyle): [string, Region][] {
	const { options, row, rows, left, right, columns } = cell;
	const whole = wholeTable(cell);
	const isTop = options.headerRow && row === 0;
	const isBottom = options.totalRow && row === rows - 1;
	const isFirst = options.firstColumn && left === 0;
	const isLast = options.lastColumn && right >= columns - 1;
	const own = { top: row, bottom: row, left, right };
	const ends: [string, Region, boolean][] = [
		["firstRow", { ...whole, bottom: 0 }, isTop],
		["lastRow", { ...whole, top: rows - 1 }, isBottom],
		["firstCol", { ...whole, right }, isFirst],
		["lastCol", { ...whole, left }, isLast],
		["neCell", own, isTop && isLast],
		["nwCell", own, isTop && isFirst],
		["seCell", own, isBottom && isLast],
		["swCell", own, isBottom && isFirst],
	];
	return ends.flatMap(([name, region, isIn]) => (isIn ? [[name, region]] : []));
}

/** The parts of its table's style that a cell shows, each over those before it. */
export function styleParts(cell: CellStyle, sizes: BandSizes): StylePart[] {
	const { row, left, right } = cell;
	const regions: [string, Region][] = [
		["wholeTable", wholeTable(cell)],
		...bandsOf(cell, sizes),
		...endsOf(cell),
	];
	return regions.map(([name, region]) => ({
		name,
		edges: {
			top: row === region.top,
			bottom: row === region.bottom,
			left: left <= region.left,
			right: right >= region.right,
		},
	}));
}
