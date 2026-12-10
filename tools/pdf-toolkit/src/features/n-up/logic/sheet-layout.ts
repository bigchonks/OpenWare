/** Where one page goes on a sheet, in points from the sheet's bottom left corner. */
export interface Cell {
	x: number;
	y: number;
	width: number;
	height: number;
}

/** The pages per sheet the user can choose. */
export type PagesPerSheet = 2 | 4;

/** The grids as columns by rows, keyed by pages per sheet. */
const grids: Record<PagesPerSheet, readonly [number, number]> = { 2: [2, 1], 4: [2, 2] };

/** The sheet size and its cells, left to right and top to bottom, for `perSheet` pages of a
 * `width` by `height` page: landscape for two pages, the page's portrait shape for four. */
export function sheetLayout(
	perSheet: PagesPerSheet,
	width: number,
	height: number,
): { size: [number, number]; cells: Cell[] } {
	const long = Math.max(width, height);
	const short = Math.min(width, height);
	const size: [number, number] = perSheet === 2 ? [long, short] : [short, long];
	const [columns, rows] = grids[perSheet];
	const cellWidth = size[0] / columns;
	const cellHeight = size[1] / rows;
	const cells = Array.from({ length: columns * rows }, (_, index) => ({
		x: (index % columns) * cellWidth,
		y: size[1] - (Math.floor(index / columns) + 1) * cellHeight,
		width: cellWidth,
		height: cellHeight,
	}));
	return { size, cells };
}
