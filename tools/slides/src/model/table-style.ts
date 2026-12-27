import type { SlidesTableStyleOptions } from "@openware/tool-sdk/headless";
import type { DrawingContext } from "./colour.ts";
import { type DrawnFill, NO_FILL, ownFill, referencedFill } from "./fill.ts";
import { type DrawnLine, readLine } from "./line.ts";
import { NO_STYLE_ID, predefinedStyle, styleDefinition } from "./table-styles.ts";
import { styleOfEveryLevel } from "./text.ts";
import { referencedEffects } from "./visual-effects.ts";
import { childElements, childrenNamed, element, findChild, type XmlElement } from "./xml.ts";

/** The sides of a cell. */
export type Side = "left" | "right" | "top" | "bottom";

/** A table's size and style options, which tell the part of its style that each cell shows. */
export interface StyledGrid {
	readonly rows: number;
	readonly columns: number;
	readonly options: SlidesTableStyleOptions;
}

/** A cell's place in a table, counting from 0. */
interface GridPlace {
	readonly row: number;
	readonly column: number;
}

/** A part of a table style, by the name of its element, and whether it is one row or one column of the table. */
interface StylePart {
	readonly name: string;
	readonly isRow: boolean;
	readonly isColumn: boolean;
	/** How close it is to a cell in it, among all the parts there are: the closest is 0. */
	readonly rank: number;
}

/** What a part of a table style gives the cells in it. */
interface PartFormat {
	readonly text: XmlElement | undefined;
	readonly fill: DrawnFill | undefined;
	/** Its lines by the names of their elements, such as a:insideH. */
	readonly lines: ReadonlyMap<string, DrawnLine>;
}

/** A line of a table style, and how close the part that gives it is to the cell: the closest is 0. */
interface StyledLine {
	readonly line: DrawnLine;
	readonly rank: number;
}

/** What a table style gives the cell at a place. */
interface CellStyle {
	/** The list styles that apply to its text, the closest first. */
	readonly texts: readonly XmlElement[];
	readonly fill: DrawnFill | undefined;
	line(side: Side): StyledLine | undefined;
}

/** The definition of the style with an id: the file's own among `defined`, the predefined one, or that of no style. */
function definitionOf(id: string, defined: XmlElement | undefined): XmlElement | undefined {
	const own = childrenNamed(defined, "a:tblStyle").find(
		({ attributes }) => attributes.styleId === id,
	);
	if (own !== undefined) return own;
	const style = predefinedStyle(id) ?? predefinedStyle(NO_STYLE_ID);
	return style && styleDefinition(style);
}

/** Whether a:tcTxStyle switches bold or italic on or off, as run properties write it. */
function switched(value: string | undefined): number | undefined {
	if (value === undefined || value === "def") return undefined;
	return value === "on" ? 1 : 0;
}

/** The list style that a part's a:tcTxStyle amounts to. */
function readPartText(text: XmlElement | undefined): XmlElement | undefined {
	if (text === undefined) return undefined;
	const reference = findChild(text, "a:fontRef");
	const own = childElements(text).find(({ name }) => !["a:fontRef", "a:font"].includes(name));
	const colour = own ?? childElements(reference)[0];
	const font = reference?.attributes.idx === "major" ? "+mj-lt" : "+mn-lt";
	const { b, i } = text.attributes;
	const defaults = element("a:defRPr", { b: switched(b), i: switched(i) }, [
		...(colour === undefined ? [] : [element("a:solidFill", {}, [colour])]),
		...(reference === undefined ? [] : [element("a:latin", { typeface: font })]),
	]);
	return styleOfEveryLevel(defaults);
}

/** The fill that an a:tcStyle or an a:tblBg gives, its own or one of the theme. */
function readPartFill(
	style: XmlElement | undefined,
	context: DrawingContext,
): DrawnFill | undefined {
	const reference = findChild(style, "a:fillRef");
	const own = ownFill(findChild(style, "a:fill"), context);
	return own ?? (reference && referencedFill(reference, context));
}

function readPart(part: XmlElement, context: DrawingContext): PartFormat {
	const style = findChild(part, "a:tcStyle");
	const lines = childElements(findChild(style, "a:tcBdr")).map((side) => {
		const line = readLine(findChild(side, "a:ln"), findChild(side, "a:lnRef"), context);
		return [side.name, line] as const;
	});
	return {
		text: readPartText(findChild(part, "a:tcTxStyle")),
		fill: readPartFill(style, context),
		lines: new Map(lines),
	};
}

/** The number, 1 or 2, of the band that a row or column is in, counted after a header if there is one. */
function bandOf(index: number, hasHeader: boolean): number {
	return ((index - (hasHeader ? 1 : 0)) % 2) + 1;
}

/** The parts of a table style that a cell is in, the closest first. */
function partsAt(
	{ rows, columns, options }: StyledGrid,
	{ row, column }: GridPlace,
): readonly StylePart[] {
	const isHeader = options.headerRow && row === 0;
	const isTotal = options.totalRow && row === rows - 1;
	const isFirst = options.firstColumn && column === 0;
	const isLast = options.lastColumn && column === columns - 1;
	const isInBand = options.bandedRows && !isHeader && !isTotal;
	const isInColumnBand = options.bandedColumns && !isFirst && !isLast;
	const corner = { isRow: true, isColumn: true };
	const wholeRow = { isRow: true, isColumn: false };
	const wholeColumn = { isRow: false, isColumn: true };
	const parts = [
		{ holds: isHeader && isFirst, name: "a:nwCell", ...corner },
		{ holds: isHeader && isLast, name: "a:neCell", ...corner },
		{ holds: isTotal && isFirst, name: "a:swCell", ...corner },
		{ holds: isTotal && isLast, name: "a:seCell", ...corner },
		{ holds: isHeader, name: "a:firstRow", ...wholeRow },
		{ holds: isTotal, name: "a:lastRow", ...wholeRow },
		{ holds: isFirst, name: "a:firstCol", ...wholeColumn },
		{ holds: isLast, name: "a:lastCol", ...wholeColumn },
		{ holds: isInBand, name: `a:band${bandOf(row, options.headerRow)}H`, ...wholeRow },
		{
			holds: isInColumnBand,
			name: `a:band${bandOf(column, options.firstColumn)}V`,
			...wholeColumn,
		},
		{ holds: true, name: "a:wholeTbl", isRow: false, isColumn: false },
	];
	return parts.map((part, rank) => ({ ...part, rank })).filter(({ holds }) => holds);
}

/** The element of a part's line on a side of a cell: the side's own at the part's edge, else that of the lines inside it. */
function lineName(
	{ rows, columns }: StyledGrid,
	{ row, column }: GridPlace,
	{ isRow, isColumn }: StylePart,
	side: Side,
): string {
	const isAtEdge = {
		left: isColumn || column === 0,
		right: isColumn || column === columns - 1,
		top: isRow || row === 0,
		bottom: isRow || row === rows - 1,
	};
	if (isAtEdge[side]) return `a:${side}`;
	return side === "left" || side === "right" ? "a:insideV" : "a:insideH";
}

/** A table style as a table shows it: its name, and what it gives the cell at each place. */
export interface TableStyle {
	readonly name: string;
	/** What it fills the whole table with, behind the cells. */
	readonly background: DrawnFill;
	/** The a:effectLst that it gives the table. */
	readonly effects: XmlElement | undefined;
	at(place: GridPlace): CellStyle;
}

/** Reads the style with an id for a table. `defined` is the presentation's a:tblStyleLst. */
export function readTableStyle(
	id: string,
	grid: StyledGrid,
	{ defined, context }: { defined: XmlElement | undefined; context: DrawingContext },
): TableStyle {
	const definition = definitionOf(id, defined);
	const formats = new Map(
		childElements(definition).map((part) => [part.name, readPart(part, context)]),
	);
	const background = findChild(definition, "a:tblBg");
	return {
		name: predefinedStyle(id)?.name ?? definition?.attributes.styleName ?? "",
		background: readPartFill(background, context) ?? NO_FILL,
		effects:
			findChild(background, "a:effect/a:effectLst") ??
			referencedEffects(findChild(background, "a:effectRef"), context),
		at(place) {
			const parts = partsAt(grid, place).flatMap((part) => {
				const format = formats.get(part.name);
				return format === undefined ? [] : [{ part, format }];
			});
			return {
				texts: parts.flatMap(({ format }) => format.text ?? []),
				fill: parts.find(({ format }) => format.fill !== undefined)?.format.fill,
				line(side) {
					for (const { part, format } of parts) {
						const line = format.lines.get(lineName(grid, place, part, side));
						if (line !== undefined) return { line, rank: part.rank };
					}
					return undefined;
				},
			};
		},
	};
}
