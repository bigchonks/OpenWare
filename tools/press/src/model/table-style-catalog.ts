import type { LineSettings } from "./box-elements.ts";

/** A line of a table style, or null for none where another part of the style has one. */
type StyleLine = LineSettings | null;

/** The borders that a part of a table style can set, those inside being between its cells. */
export type StyleBorder = "top" | "left" | "bottom" | "right" | "insideH" | "insideV";

type StyleBorders = Readonly<Partial<Record<StyleBorder, StyleLine>>>;

/** What a part of a table style sets. Colours are given by their names, as commands take them. */
export interface PartLook {
	readonly bold?: boolean;
	readonly italic?: boolean;
	readonly capitals?: boolean;
	readonly headingFont?: boolean;
	/** The size of its text in points. */
	readonly size?: number;
	readonly colour?: string;
	readonly isRight?: boolean;
	readonly borders?: StyleBorders;
	readonly fill?: string;
}

/** What a table style sets for the whole table, and for the parts that it draws apart. */
interface TableLook {
	readonly whole: PartLook;
	/** The parts by the names that files give them, such as firstRow, in their order there. */
	readonly parts: Readonly<Partial<Record<PartName, PartLook>>>;
}

type PartName =
	| "firstRow"
	| "lastRow"
	| "firstCol"
	| "lastCol"
	| "band1Vert"
	| "band1Horz"
	| "neCell"
	| "nwCell"
	| "seCell"
	| "swCell";

/** The families that come in Text 1 and in each accent, as the list and the grid both have them. */
type ColouredKind = "1 Light" | "2" | "3" | "4" | "5 Dark" | "6 Colourful" | "7 Colourful";

/** The names of the families, each of which the interface has in its own language. */
type FamilyName =
	| "Table Grid"
	| "Table Grid Light"
	| `Plain Table ${1 | 2 | 3 | 4 | 5}`
	| `${"Grid" | "List"} Table ${ColouredKind}`;

/** The groups of the gallery of table styles. */
export type TableStyleGroup = "plain" | "grid" | "list";

/** A kind of table style, which may come in several colours. */
export interface TableStyleFamily {
	/** The name of its style in Text 1, or of its only one. */
	readonly name: FamilyName;
	readonly group: TableStyleGroup;
	/** Its name in files where that differs. */
	readonly written?: string;
	/** Its place in lists of styles, and that of each of its colours. */
	readonly priority: number;
	/** What it sets in a base colour, which one that comes in no colours leaves out. */
	look(base: string): TableLook;
}

const BAND_GREY = "Background 1, Darker 5%";
const LINE_GREY = "Background 1, Darker 25%";
const DARK_GREY = "Text 1, Lighter 50%";
const PAPER = "Background 1";

const BOLD: PartLook = { bold: true };

function line(colour: string, width = 0.5): LineSettings {
	return { style: "Single solid line", width, colour };
}

function doubleLine(colour: string, width = 0.5): LineSettings {
	return { style: "Double solid lines", width, colour };
}

function lighter(base: string, percent: number): string {
	return `${base}, Lighter ${percent}%`;
}

/** A line round the table. */
function around(each: LineSettings): StyleBorders {
	return { top: each, left: each, bottom: each, right: each };
}

/** A line round every cell. */
function everywhere(each: LineSettings): StyleBorders {
	return { ...around(each), insideH: each, insideV: each };
}

/** A header row that a colour fills from side to side. */
function filledHeader(colour: string): PartLook {
	const borders = { ...around(line(colour)), insideV: null };
	return { ...BOLD, colour: PAPER, fill: colour, borders };
}

/** Bands of rows and of columns that a colour fills. */
function filledBands(fill: string): TableLook["parts"] {
	return { band1Vert: { fill }, band1Horz: { fill } };
}

/** Bands with a line at each side. */
function linedBands(each: LineSettings): TableLook["parts"] {
	return {
		band1Vert: { borders: { left: each, right: each } },
		band1Horz: { borders: { top: each, bottom: each } },
	};
}

/** The first and last rows and columns in bold, the rows with a line towards the others. */
function boldEnds(below: LineSettings | undefined, above: LineSettings | undefined) {
	return {
		firstRow: { ...BOLD, ...(below && { borders: { bottom: below } }) },
		lastRow: { ...BOLD, ...(above && { borders: { top: above } }) },
		firstCol: BOLD,
		lastCol: BOLD,
	} satisfies TableLook["parts"];
}

/** The corners without the lines that the first and last columns have towards the others. */
const CORNERS_APART: TableLook["parts"] = {
	neCell: { borders: { left: null } },
	nwCell: { borders: { right: null } },
	seCell: { borders: { left: null } },
	swCell: { borders: { right: null } },
};

/** The first and last rows and columns in large slanted letters of the heading font, each with a line towards the others. */
function slantedEnds(each: LineSettings): TableLook["parts"] {
	const slanted: PartLook = { headingFont: true, italic: true, size: 13 };
	return {
		firstRow: { ...slanted, borders: { bottom: each } },
		lastRow: { ...slanted, borders: { top: each } },
		firstCol: { ...slanted, isRight: true, borders: { right: each } },
		lastCol: { ...slanted, borders: { left: each } },
	};
}

/** A grid that is open round its first and last rows and columns. */
function openGrid(base: string): TableLook {
	const each = line(lighter(base, 40));
	const noRow = { left: null, right: null, insideV: null };
	const noColumn = { top: null, bottom: null, insideH: null };
	const fill = PAPER;
	return {
		whole: { borders: everywhere(each) },
		parts: {
			firstRow: { ...BOLD, fill, borders: { ...noRow, top: null } },
			lastRow: { ...BOLD, fill, borders: { ...noRow, bottom: null } },
			firstCol: { italic: true, isRight: true, fill, borders: { ...noColumn, left: null } },
			lastCol: { italic: true, fill, borders: { ...noColumn, right: null } },
			...filledBands(lighter(base, 80)),
			neCell: { borders: { bottom: each } },
			nwCell: { borders: { bottom: each } },
			seCell: { borders: { top: each } },
			swCell: { borders: { top: each } },
		},
	};
}

/** A look whose text has a darker shade of the base colour. */
function coloured({ whole, parts }: TableLook, base: string): TableLook {
	return { whole: { ...whole, colour: `${base}, Darker 25%` }, parts };
}

/** The style of a new table. */
export const TABLE_GRID: TableStyleFamily = {
	name: "Table Grid",
	group: "plain",
	priority: 39,
	look: () => ({ whole: { borders: everywhere(line("Automatic")) }, parts: {} }),
};

const PLAIN_TABLES: readonly TableStyleFamily[] = [
	TABLE_GRID,
	{
		name: "Table Grid Light",
		group: "plain",
		written: "Grid Table Light",
		priority: 40,
		look: () => ({ whole: { borders: everywhere(line(LINE_GREY)) }, parts: {} }),
	},
	{
		name: "Plain Table 1",
		group: "plain",
		priority: 41,
		look: () => ({
			whole: { borders: everywhere(line(LINE_GREY)) },
			parts: { ...boldEnds(undefined, doubleLine(LINE_GREY)), ...filledBands(BAND_GREY) },
		}),
	},
	{
		name: "Plain Table 2",
		group: "plain",
		priority: 42,
		look: () => ({
			whole: { borders: { top: line(DARK_GREY), bottom: line(DARK_GREY) } },
			parts: { ...boldEnds(undefined, undefined), ...linedBands(line(DARK_GREY)) },
		}),
	},
	{
		name: "Plain Table 3",
		group: "plain",
		priority: 43,
		look: () => {
			const strong: PartLook = { bold: true, capitals: true };
			const each = line(DARK_GREY);
			return {
				whole: {},
				parts: {
					firstRow: { ...strong, borders: { bottom: each } },
					lastRow: strong,
					firstCol: { ...strong, borders: { right: each } },
					lastCol: strong,
					...filledBands(BAND_GREY),
				},
			};
		},
	},
	{
		name: "Plain Table 4",
		group: "plain",
		priority: 44,
		look: () => ({
			whole: {},
			parts: { ...boldEnds(undefined, undefined), ...filledBands(BAND_GREY) },
		}),
	},
	{
		name: "Plain Table 5",
		group: "plain",
		priority: 45,
		look: () => ({
			whole: {},
			parts: {
				...slantedEnds(line(DARK_GREY)),
				...filledBands(BAND_GREY),
				...CORNERS_APART,
			},
		}),
	},
];

/** The grid of small lines that Grid Tables 1 and 6 have, with a thick one under the header row. */
function thickHeaded(base: string, grid: string): TableLook {
	const ruled = lighter(base, 40);
	return {
		whole: { borders: everywhere(line(grid)) },
		parts: boldEnds(line(ruled, 1.5), doubleLine(ruled)),
	};
}

const GRID_TABLES: readonly TableStyleFamily[] = [
	{
		name: "Grid Table 1 Light",
		group: "grid",
		priority: 46,
		look: (base) => thickHeaded(base, lighter(base, 60)),
	},
	{
		name: "Grid Table 2",
		group: "grid",
		priority: 47,
		look: (base) => {
			const ruled = lighter(base, 40);
			const thin = line(ruled, 0.25);
			return {
				whole: { borders: { top: thin, bottom: thin, insideH: thin, insideV: thin } },
				parts: {
					...boldEnds(line(ruled, 1.5), doubleLine(ruled, 0.25)),
					...filledBands(lighter(base, 80)),
				},
			};
		},
	},
	{ name: "Grid Table 3", group: "grid", priority: 48, look: openGrid },
	{
		name: "Grid Table 4",
		group: "grid",
		priority: 49,
		look: (base) => ({
			whole: { borders: everywhere(line(lighter(base, 40))) },
			parts: {
				...boldEnds(undefined, doubleLine(lighter(base, 40))),
				firstRow: filledHeader(base),
				...filledBands(lighter(base, 80)),
			},
		}),
	},
	{
		name: "Grid Table 5 Dark",
		group: "grid",
		priority: 50,
		look: (base) => {
			const strong: PartLook = { ...BOLD, colour: PAPER, fill: base };
			const strongRow: PartLook = { ...strong, borders: { insideV: null } };
			return {
				whole: { borders: everywhere(line(PAPER)), fill: lighter(base, 80) },
				parts: {
					firstRow: strongRow,
					lastRow: strongRow,
					firstCol: strong,
					lastCol: strong,
					...filledBands(lighter(base, 60)),
				},
			};
		},
	},
	{
		name: "Grid Table 6 Colourful",
		group: "grid",
		written: "Grid Table 6 Colorful",
		priority: 51,
		look: (base) => {
			const { whole, parts } = coloured(thickHeaded(base, lighter(base, 40)), base);
			return { whole, parts: { ...parts, ...filledBands(lighter(base, 80)) } };
		},
	},
	{
		name: "Grid Table 7 Colourful",
		group: "grid",
		written: "Grid Table 7 Colorful",
		priority: 52,
		look: (base) => coloured(openGrid(base), base),
	},
];

const LIST_TABLES: readonly TableStyleFamily[] = [
	{
		name: "List Table 1 Light",
		group: "list",
		priority: 46,
		look: (base) => {
			const ruled = line(lighter(base, 40));
			return {
				whole: {},
				parts: { ...boldEnds(ruled, ruled), ...filledBands(lighter(base, 80)) },
			};
		},
	},
	{
		name: "List Table 2",
		group: "list",
		priority: 47,
		look: (base) => {
			const ruled = line(lighter(base, 40));
			return {
				whole: { borders: { top: ruled, bottom: ruled, insideH: ruled } },
				parts: { ...boldEnds(undefined, undefined), ...filledBands(lighter(base, 80)) },
			};
		},
	},
	{
		name: "List Table 3",
		group: "list",
		priority: 48,
		look: (base) => ({
			whole: { borders: around(line(base)) },
			parts: {
				...boldEnds(undefined, doubleLine(base)),
				firstRow: { ...BOLD, colour: PAPER, fill: base },
				...linedBands(line(base)),
			},
		}),
	},
	{
		name: "List Table 4",
		group: "list",
		priority: 49,
		look: (base) => {
			const ruled = lighter(base, 40);
			return {
				whole: { borders: { ...around(line(ruled)), insideH: line(ruled) } },
				parts: {
					...boldEnds(undefined, doubleLine(ruled)),
					firstRow: filledHeader(base),
					...filledBands(lighter(base, 80)),
				},
			};
		},
	},
	{
		name: "List Table 5 Dark",
		group: "list",
		priority: 50,
		look: (base) => ({
			whole: { colour: PAPER, fill: base, borders: around(line(base, 3)) },
			parts: { ...boldEnds(line(PAPER, 1.5), undefined), ...linedBands(line(PAPER)) },
		}),
	},
	{
		name: "List Table 6 Colourful",
		group: "list",
		written: "List Table 6 Colorful",
		priority: 51,
		look: (base) => {
			const ruled = line(base);
			const look: TableLook = {
				whole: { borders: { top: ruled, bottom: ruled } },
				parts: { ...boldEnds(ruled, doubleLine(base)), ...filledBands(lighter(base, 80)) },
			};
			return coloured(look, base);
		},
	},
	{
		name: "List Table 7 Colourful",
		group: "list",
		written: "List Table 7 Colorful",
		priority: 52,
		look: (base) => {
			const parts = {
				...slantedEnds(line(base)),
				...filledBands(lighter(base, 80)),
				...CORNERS_APART,
			};
			return coloured({ whole: {}, parts }, base);
		},
	},
];

/** Every kind of built-in table style, in the order of the gallery. */
export const TABLE_FAMILIES: readonly TableStyleFamily[] = [
	...PLAIN_TABLES,
	...GRID_TABLES,
	...LIST_TABLES,
];
