// Part F of the spec, tables (press.tables to press.quick-tables): the fields its criteria
// read, added to the core's interfaces in the block below.
import type { PressColour } from "./press.ts";

declare module "./press.ts" {
	// press.tables, press.table-handles, press.table-size, press.table-properties, press.table-design
	interface PressTable {
		/** Where it starts on its page, in points from the page's left edge: the middle of its left border, where column 1 begins. 72 for a new table on a page with 72 pt margins. */
		readonly left: number;
		/** Where it starts on its page, in points from the page's top edge: where row 1 begins. */
		readonly top: number;
		/** Its width as drawn in points: the widths of its columns together. */
		readonly width: number;
		/** Text wrapping in Table Properties: none, as in a new table, or around, as after dragging its move handle. */
		readonly wrapping: "none" | "around";
		/** Which items of Table > Style Options are checked. */
		readonly options: PressTableOptions;
	}

	// press.table-handles, press.table-size
	interface PressRow {
		/** Its height as drawn in points, from where it begins to where the next one does: the height set, or more where its text needs more; a row set to exactly has the height set. The parts of a row broken across pages are added up. */
		readonly height: number;
	}

	// press.table-size, press.table-design, press.table-borders
	interface PressCell {
		/** Its width as drawn in points, its margins included: the widths of the columns it spans together. */
		readonly width: number;
		/** The colour that fills it: its own shading, else what its table style and the style options give a cell in its place, such as the header row's; null when nothing fills it. A row below the first of a cell merged down gives the merged cell's. */
		readonly fill: PressColour | null;
		/** The border it shows on each side, its own or its table's or table style's, null where it shows none. The border two cells share is one line and shows the same in both. The rows a cell merged down covers show no line between them. Gridlines are no borders. */
		readonly borders: {
			readonly top: PressTableBorder | null;
			readonly bottom: PressTableBorder | null;
			readonly left: PressTableBorder | null;
			readonly right: PressTableBorder | null;
			/** From its top-left to its bottom-right corner, Diagonal Down Border. */
			readonly diagonalDown: PressTableBorder | null;
			/** From its bottom-left to its top-right corner, Diagonal Up Border. */
			readonly diagonalUp: PressTableBorder | null;
		};
	}

	// press.table-borders, press.draw-table, press.new-table-style
	interface PressState {
		/** The Table menu's pen and switches, which hold for every table: they are the view's, not saved in the file. */
		readonly tableTools: PressTableTools;
		/** The names of the styles the Table > Table Styles gallery lists now, in its order, those made with New Table Style among them. A table's `style` is one of these names, such as Table Grid or Grid Table 4 - Accent 1, or Table Normal for a table without a style. */
		readonly tableStyles: readonly string[];
	}
}

/** Table > Style Options, each true while checked: Header Row, Banded Rows and First Column for a new table. */
export interface PressTableOptions {
	readonly headerRow: boolean;
	readonly totalRow: boolean;
	readonly bandedRows: boolean;
	readonly firstColumn: boolean;
	readonly lastColumn: boolean;
	readonly bandedColumns: boolean;
}

/** A line round or across a cell. */
export interface PressTableBorder {
	/** Its line, by the name the Style list of Borders and Shading gives it, such as Single solid line, Dotted or Double solid lines. */
	readonly style: string;
	/** Its width in points, the one Pen Weight sets, such as 0.5; for a double line the width of one of its lines, as w:sz counts it. */
	readonly width: number;
	/** Its colour; Automatic gives theme Automatic. */
	readonly colour: PressColour;
}

/** The Table menu's pen and switches. */
export interface PressTableTools {
	/** The pen Borders, Border Painter and Draw Table draw with: Pen Style's item, by the names of PressTableBorder or No Border (Single solid line at the start), Pen Weight in points (0.5) and Pen Colour (theme Automatic). */
	readonly pen: {
		readonly style: string;
		readonly weight: number;
		readonly colour: PressColour;
	};
	/** True while Border Painter is on. */
	readonly borderPainter: boolean;
	/** True while Draw Table is on. */
	readonly drawTable: boolean;
	/** True while Eraser is on. */
	readonly eraser: boolean;
	/** True while View Gridlines is checked, false at the start: dashed gridlines show where cells have no border. */
	readonly gridlines: boolean;
}
