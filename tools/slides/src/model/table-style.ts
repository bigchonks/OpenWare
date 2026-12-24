import type { SlidesTableStyleOptions } from "@openware/tool-sdk/headless";
import type { DrawingContext } from "./colour.ts";
import { type DrawnFill, ownFill, referencedFill } from "./fill.ts";
import { type DrawnLine, readLine } from "./line.ts";
import { styleOfEveryLevel } from "./text.ts";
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

/** The style that new tables have, and the one of tables without a style, by the ids that files name them by. */
export const MEDIUM_STYLE_2 = "{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}";
const NO_STYLE = "{2D5ABB26-0587-4C30-8999-92F81FD0307C}";

/** The widths of a table style's thin and thick lines in EMU. */
const THIN = 12_700;
const THICK = 38_100;

function schemeColour(name: string, ...changes: readonly XmlElement[]): XmlElement {
	return element("a:schemeClr", { val: name }, changes);
}

/** The text of a part of a style: the theme's body font in a colour, bold for headings. */
function partText(colour: string, isBold: boolean): XmlElement {
	return element("a:tcTxStyle", { b: isBold ? "on" : undefined }, [
		element("a:fontRef", { idx: "minor" }),
		schemeColour(colour),
	]);
}

/** Lines in the background's colour on the sides named. */
function partLines(sides: readonly string[], width: number): XmlElement {
	const line = element("a:ln", { w: width, cmpd: "sng" }, [
		element("a:solidFill", {}, [schemeColour("lt1")]),
	]);
	return element(
		"a:tcBdr",
		{},
		sides.map((side) => element(`a:${side}`, {}, [line])),
	);
}

/** A fill in Accent 1, or in the tint of it. */
function partFill(tint?: number): XmlElement {
	const changes = tint === undefined ? [] : [element("a:tint", { val: tint })];
	return element("a:fill", {}, [element("a:solidFill", {}, [schemeColour("accent1", ...changes)])]);
}

function headingPart(name: string, ...lines: readonly XmlElement[]): XmlElement {
	return element(name, {}, [
		partText("lt1", true),
		element("a:tcStyle", {}, [...lines, partFill()]),
	]);
}

function bandPart(name: string): XmlElement {
	return element(name, {}, [element("a:tcStyle", {}, [partFill(40_000)])]);
}

/** The definition of Medium Style 2 - Accent 1, which files name without holding it. */
function mediumStyle(): XmlElement {
	const everySide = ["left", "right", "top", "bottom", "insideH", "insideV"];
	const whole = element("a:tcStyle", {}, [partLines(everySide, THIN), partFill(20_000)]);
	const attributes = { styleId: MEDIUM_STYLE_2, styleName: "Medium Style 2 - Accent 1" };
	return element("a:tblStyle", attributes, [
		element("a:wholeTbl", {}, [partText("dk1", false), whole]),
		bandPart("a:band1H"),
		bandPart("a:band1V"),
		headingPart("a:lastCol"),
		headingPart("a:firstCol"),
		headingPart("a:lastRow", partLines(["top"], THICK)),
		headingPart("a:firstRow", partLines(["bottom"], THICK)),
	]);
}

/** The styles that files name without holding them. */
const KNOWN_STYLES: readonly XmlElement[] = [
	mediumStyle(),
	element("a:tblStyle", { styleId: NO_STYLE, styleName: "No Style, No Grid" }),
];

/** The definition of the style with an id: the file's own among `defined`, the known one, or no style. */
function definitionOf(id: string, defined: XmlElement | undefined): XmlElement | undefined {
	const styles = [...childrenNamed(defined, "a:tblStyle"), ...KNOWN_STYLES];
	return styles.find(({ attributes }) => attributes.styleId === id) ?? KNOWN_STYLES.at(-1);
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
	return parts.filter(({ holds }) => holds);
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
	return {
		name: definition?.attributes.styleName ?? "",
		at(place) {
			const parts = partsAt(grid, place).flatMap((part) => {
				const format = formats.get(part.name);
				return format === undefined ? [] : [{ part, format }];
			});
			return {
				texts: parts.flatMap(({ format }) => format.text ?? []),
				fill: parts.find(({ format }) => format.fill !== undefined)?.format.fill,
				line(side) {
					const lines = parts.map(({ part, format }) =>
						format.lines.get(lineName(grid, place, part, side)),
					);
					const rank = lines.findIndex((line) => line !== undefined);
					const line = lines[rank];
					return line && { line, rank };
				},
			};
		},
	};
}
