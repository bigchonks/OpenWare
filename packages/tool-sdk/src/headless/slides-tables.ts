// Part E of the spec, tables, charts and SmartArt (slides.tables to slides.smartart-convert): the fields its criteria read, added to the core's interfaces in the block below.
import type { SlidesColour, SlidesFill, SlidesLine, SlidesText } from "./slides.ts";

declare module "./slides.ts" {
	// slides.tables, slides.charts, slides.smartart
	interface SlideObject {
		/** A table's grid, cells, style and style options; null for every other kind of object. */
		readonly table: SlidesTable | null;
		/** A chart's type, data and elements; null for every other kind of object. */
		readonly chart: SlidesChart | null;
		/** A SmartArt graphic's layout, Text Pane lines and drawn shapes; null for every other kind of object. */
		readonly smartart: SlidesSmartArt | null;
	}

	// slides.tables, slides.smartart
	interface SlidesSelection {
		/** The cell of the table being edited (`editing`) that holds the text cursor, from 1; null while no table cell has the cursor. `text` then counts offsets in this cell's text. */
		readonly cell: SlidesCellPosition | null;
		/** The selected cells of that table, row by row, as dragging across cells, Select Row, Select Column or Select Table selects them; empty while only the cursor is in a cell and while no table is being edited. */
		readonly cells: readonly SlidesCellPosition[];
		/** The selected shape inside the selected SmartArt graphic, as the Text Pane line it shows, from 1; null while the whole graphic or no graphic is selected. */
		readonly smartartLine: number | null;
	}

	// slides.table-design, slides.draw-table
	interface SlidesState {
		/** The Table menu's pen and switches, which hold for every table: they are the view's, not saved in the file. */
		readonly tableTools: SlidesTableTools;
	}
}

/** A cell of a table, by its row and grid column, each counting from 1. */
export interface SlidesCellPosition {
	readonly row: number;
	readonly column: number;
}

/** What a table holds and how it is drawn. */
export interface SlidesTable {
	/** Each grid column's width in points, left to right (a:gridCol). */
	readonly columns: readonly number[];
	/** Each row's height in points, top to bottom (a:tr). */
	readonly rows: readonly number[];
	/** Its cells row by row, one for each grid column in every row; a cell covered by a merged cell before it is there with `merged` true. */
	readonly cells: readonly (readonly SlidesTableCell[])[];
	/** Its table style as Table Styles names it, such as Medium Style 2 - Accent 1, or No Style, No Grid after Clear Table. */
	readonly style: string;
	/** Which of Style Options are checked. */
	readonly options: SlidesTableStyleOptions;
}

/** Table > Style Options, each true while checked: Header Row and Banded Rows for a new table. */
export interface SlidesTableStyleOptions {
	readonly headerRow: boolean;
	readonly totalRow: boolean;
	readonly bandedRows: boolean;
	readonly firstColumn: boolean;
	readonly lastColumn: boolean;
	readonly bandedColumns: boolean;
}

export interface SlidesTableCell {
	/** Its text; an empty cell's is one empty paragraph, and a covered cell's is one empty paragraph too. */
	readonly text: SlidesText;
	/** How many rows it spans: 1 unless it was merged with the cells below it (rowSpan). */
	readonly rowSpan: number;
	/** How many grid columns it spans: 1 unless it was merged with the cells beside it or another cell of its column was split (gridSpan). */
	readonly columnSpan: number;
	/** True for a cell covered by a merged cell above or before it (hMerge, vMerge): it shows nothing of its own. */
	readonly merged: boolean;
	/** The space between its borders and its text in points: 7.2 left and right and 3.6 top and bottom for a new table. */
	readonly margins: {
		readonly left: number;
		readonly right: number;
		readonly top: number;
		readonly bottom: number;
	};
	/** How its paragraphs are aligned, as Table > Align checks Align Left, Centre or Align Right for it: left for a new table. */
	readonly align: "left" | "centre" | "right";
	/** Where its text sits, as Table > Align checks Align Top, Centre Vertically or Align Bottom for it: top for a new table. */
	readonly vertical: "top" | "middle" | "bottom";
	/** The fill it shows: its own shading, else what its table style gives a cell in its place, such as the header row's or a banded row's fill. */
	readonly fill: SlidesFill;
	/** The border it shows on each side, its own or its table style's; the border two cells share shows the same in both. A side with none has kind none. */
	readonly borders: {
		readonly left: SlidesLine;
		readonly right: SlidesLine;
		readonly top: SlidesLine;
		readonly bottom: SlidesLine;
	};
}

/** The Table menu's pen and switches. */
export interface SlidesTableTools {
	/** The pen Borders and Draw Table draw with: Pen Style's item (Solid line at the start), Pen Weight in points (1) and Pen Colour (Text 1). */
	readonly pen: {
		readonly style: string;
		readonly weight: number;
		readonly colour: SlidesColour;
	};
	/** True while View Gridlines is checked, as at the start: dashed gridlines show where cells have no border. */
	readonly gridlines: boolean;
	/** True while Draw Table is on: dragging on the slide draws with the pen. */
	readonly draw: boolean;
	/** True while Eraser is on: a click on a border erases it. */
	readonly eraser: boolean;
}

/** What a chart shows and the data it is drawn from. */
export interface SlidesChart {
	/** Its type as Insert Chart and Change Chart Type name it, such as Clustered Column, Pie or Line with Markers. */
	readonly type: string;
	/** The title it shows, such as Chart Title, or the series' name for a one-series chart with an automatic title; null while it has none (Chart Title > None). */
	readonly title: string | null;
	/** Where its legend is, as Legend Position names it; null while it has none (Legend > None). */
	readonly legend: "top" | "bottom" | "left" | "right" | "top-right" | null;
	/** Its categories in order, as the category axis labels them: the names down column A from A2, or along row 1 from B1 while `byRow`. */
	readonly categories: readonly string[];
	/** Its series in order, as Legend Entries (Series) lists them. */
	readonly series: readonly SlidesChartSeries[];
	/** True while its series come from the grid's rows, as Switch Row/Column checks it; false for a new chart, whose series are the grid's columns. */
	readonly byRow: boolean;
	/** The cells of its Edit Data grid that hold anything, keyed by reference such as B2: a number for a value, text for a name. */
	readonly grid: Readonly<Record<string, string | number>>;
	/** True while the Edit Data dialog is open on it, as inserting a chart opens it. */
	readonly dataOpen: boolean;
	/** The items Chart Styles offers for its type, in order, such as Style 1 to Style 14 for a column chart. */
	readonly styles: readonly string[];
	/** The items Quick Layout offers for its type, in order, such as Layout 1 to Layout 11 for a column chart. */
	readonly layouts: readonly string[];
}

export interface SlidesChartSeries {
	/** Its name, as the legend shows it, such as Series 1. */
	readonly name: string;
	/** Its value at each category in order; null where its cell is empty. */
	readonly values: readonly (number | null)[];
	/** The fill its columns, bars or areas show, its own or its palette's, such as Accent 1 for a new chart's first series. */
	readonly fill: SlidesFill;
}

/** What a SmartArt graphic holds and draws. */
export interface SlidesSmartArt {
	/** Its layout as Choose a SmartArt Graphic names it, such as Basic Block List or Basic Process. */
	readonly layout: string;
	/** The Text Pane's lines in order, each with its text (empty for an empty line) and its level from 1. */
	readonly lines: readonly { readonly text: string; readonly level: number }[];
	/** The shapes it draws, back to front, with their places on the slide. */
	readonly shapes: readonly SlidesSmartArtShape[];
	/** True while it is laid out from right to left, as SmartArt > Right to Left checks it. */
	readonly rightToLeft: boolean;
	/** True while the Text Pane shows beside it, as SmartArt > Text Pane checks it. */
	readonly textPane: boolean;
}

export interface SlidesSmartArtShape {
	/** The Text Pane line it shows, from 1, or null for a shape of the layout's own, such as an arrow between two shapes. */
	readonly line: number | null;
	/** Its text: its line's as the first paragraph, then the lines below it that it shows as bullets, each paragraph at its level from 1. One empty paragraph for an empty shape or one without text, such as an arrow. */
	readonly text: SlidesText;
	/** The prompt it shows while its line is empty, such as [Text], which is not part of its text; null while it has text or shows none. */
	readonly prompt: string | null;
	/** Its preset geometry as a:prstGeom names it, such as rect, roundRect or rightArrow. */
	readonly geometry: string;
	/** Its frame on the slide in points, as the drawing part places it. */
	readonly left: number;
	readonly top: number;
	readonly width: number;
	readonly height: number;
	/** Degrees clockwise, from 0 up to 360. */
	readonly rotation: number;
	readonly flipH: boolean;
	/** The fill it shows, its own or what its colours and style give it. */
	readonly fill: SlidesFill;
}
