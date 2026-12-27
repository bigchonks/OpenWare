import type { PressTableOptions } from "@openware/tool-sdk/headless";
import { borderStrokes } from "./border-strokes.ts";
import { cellBorders } from "./cell-borders.ts";
import { changeProperties } from "./change-paragraphs.ts";
import { currentDocument } from "./document.ts";
import { tableElement } from "./insert-table.ts";
import type { Area } from "./pdf-canvas.ts";
import { propertiesOf, withProperty } from "./properties.ts";
import { readShading } from "./shading.ts";
import { Sketch } from "./sketch.ts";
import type { SketchedSheet } from "./sketch-sheet.ts";
import type { TableCell } from "./stories.ts";
import { readStyles, type StyleSheet } from "./styles.ts";
import { lookElement } from "./table-options.ts";
import { readTable } from "./table-parts.ts";
import { builtInTableStyle, tableStyleElement } from "./table-styles.ts";
import { readTextLook } from "./text-look.ts";
import type { Theme } from "./theme.ts";
import { element, type XmlElement } from "./xml.ts";

/** The rows and columns of the table in a sketch, and the size of its cells in points. */
const LINES = 5;
const CELL = { width: 11, height: 7 };
/** The room round the table, which its borders reach into. */
const MARGIN = 2;
const PAPER = { hex: "#FFFFFF" };

/** The least width at which a line shows in a sketch, in points. */
const LEAST_LINE = 0.75;

/** How much of a cell's width the line that stands for its text takes, and how thick that is. */
const TEXT_SHARE = 0.55;
const TEXT_WIDTH = { bold: 1.6, plain: 0.8 };

/** A style sheet with a table style, and the style's id there. */
interface StyleSource {
	readonly styles: StyleSheet;
	readonly theme: Theme;
	readonly id: string;
}

/** Where a table style is written: in the document, or in a sheet of its own for a built-in one that the document does not have. */
function sourceOf(name: string): StyleSource | undefined {
	const { styles, theme } = currentDocument().looks;
	const known = styles.entries.find((each) => each.type === "table" && each.name === name);
	if (known !== undefined) return { styles, theme, id: known.id };
	const builtIn = builtInTableStyle(name);
	if (builtIn === undefined) return undefined;
	const sheet = element("w:styles", {}, [tableStyleElement(builtIn, theme)]);
	return { styles: readStyles(sheet), theme, id: name };
}

/** An empty table in the style with an id that shows some parts of it. */
function sampleTable(id: string, options: PressTableOptions): XmlElement {
	const size = {
		columns: LINES,
		rows: LINES,
		autofit: "fixed",
		columnWidth: 10,
		room: 50,
	} as const;
	const table = tableElement(size, id, () => element("w:p"));
	return changeProperties(table, (own) => withProperty(own, lookElement(options)), "w:tblPr");
}

/** Draws the fill of a cell and a line for its text. */
function drawCell(sketch: Sketch, { styles, theme }: StyleSource, cell: TableCell, area: Area) {
	const place = { table: cell.story.tableStyle, style: undefined };
	const shading = styles.cell(place.table, "w:tcPr").get("w:shd");
	const fill = readShading(shading, theme)?.hex ?? null;
	if (fill !== null) sketch.fillArea(area, { hex: fill });
	const { bold, colour } = readTextLook(styles.text(propertiesOf(undefined), place), theme, fill);
	const middle = area.top + area.height / 2;
	const spare = area.width * (1 - TEXT_SHARE);
	const isRight = styles.cell(place.table, "w:pPr").get("w:jc")?.attributes["w:val"] === "right";
	const left = area.left + spare * (isRight ? 0.75 : 0.25);
	sketch.line(
		{ left, top: middle },
		{ left: left + area.width * TEXT_SHARE, top: middle },
		{ paint: { hex: colour.hex }, width: bold ? TEXT_WIDTH.bold : TEXT_WIDTH.plain },
	);
}

/** Draws a small table in the table style with a name, with the parts of it that `options` tells, or nothing where there is no such style. */
export function sketchTableStyle(name: string, options: PressTableOptions): SketchedSheet {
	const sketch = new Sketch();
	const width = LINES * CELL.width + 2 * MARGIN;
	const height = LINES * CELL.height + 2 * MARGIN;
	sketch.fillArea({ left: 0, top: 0, width, height }, PAPER);
	const source = sourceOf(name);
	if (source === undefined) return { width, height, marks: sketch.marks };
	const table = readTable(sampleTable(source.id, options));
	const borders = cellBorders(table, source, () => false);
	const placed = table.rows.flatMap(({ cells }, row) =>
		cells.map((cell, column) => ({
			cell,
			area: { left: MARGIN + column * CELL.width, top: MARGIN + row * CELL.height, ...CELL },
		})),
	);
	for (const { cell, area } of placed) drawCell(sketch, source, cell, area);
	for (const { cell, area } of placed) {
		for (const stroke of borderStrokes(area, borders.get(cell) ?? {})) {
			const look = { paint: { hex: stroke.colour }, width: Math.max(LEAST_LINE, stroke.width) };
			sketch.path(stroke.path, undefined, look);
		}
	}
	return { width, height, marks: sketch.marks };
}
