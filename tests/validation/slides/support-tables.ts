import { expect } from "vitest";
import type {
	SlidesChart,
	SlidesSmartArt,
	SlidesSmartArtShape,
	SlidesTable,
	SlidesTableCell,
	SlidesText,
} from "../../../packages/tool-sdk/src/headless/index.ts";
import { fillOf } from "../../harness/office/chart-read.ts";
import { expectArrows, lineShapes } from "../../harness/office/diagram.ts";
import type { Random } from "../../harness/seed.ts";
import {
	descendants,
	expectNear,
	find,
	findAll,
	objectNamed,
	openFixture,
	type Pptx,
	type Relationship,
	type Slides,
	shapeNamed,
	TOLERANCE,
	word,
	writePptx,
	type XmlElement,
} from "./support.ts";

export {
	COLUMNS,
	cached,
	fillOf,
	flag,
	gridOf,
	isOn,
	numberOf,
	plotSeries,
	pruned,
	SAMPLE,
	seriesData,
	valOf,
} from "../../harness/office/chart-read.ts";
export {
	arrowShapes,
	drawnTexts,
	expectPlaces,
	lineShapes,
	nodeTexts,
	uniqueId,
} from "../../harness/office/diagram.ts";

// What the tests of part E share (tables, charts and SmartArt): blank.pptx with a table, chart or
// SmartArt graphic inserted, the state's tables, charts and graphics by name, and the saved
// file's a:tbl, chart part and diagram parts read as the criteria name them.

const EMU_PER_POINT = 12_700;

/** Made-up words, `count` of them, unlike each other and `taken`. */
export function words(values: Random, count: number, taken: readonly string[] = []): string[] {
	const made: string[] = [];
	for (let i = 0; i < count; i++) made.push(word(values, [...taken, ...made]));
	return made;
}

/** Each length within 0.1 pt of the one expected, and as many as expected. */
export function expectLengths(
	actual: readonly (number | undefined)[],
	expected: readonly number[],
	label: string,
): void {
	expect(actual, label).toHaveLength(expected.length);
	expected.forEach((length, index) => {
		expectNear(actual[index], length, TOLERANCE.length, `${label} ${index + 1}`);
	});
}

/** Each number named in `expected` within 0.1 of the one expected. */
export function expectNumbers(
	actual: Readonly<Record<string, number>>,
	expected: Readonly<Record<string, number>>,
	label: string,
): void {
	for (const [key, value] of Object.entries(expected)) {
		expectNear(actual[key], value, TOLERANCE.length, `${label} ${key}`);
	}
}

/** Each paragraph's text. */
export function paragraphTexts(text: SlidesText): string[] {
	return text.paragraphs.map((paragraph) => paragraph.runs.map((run) => run.text).join(""));
}

// Tables

/** A new 3 x 3 table's place: 643.2 pt wide, centred, top at 56.88 pt, rows of 29.2 pt and columns of 214.4 pt. */
export const NEW_TABLE = {
	left: 158.4,
	top: 56.88,
	width: 643.2,
	height: 87.6,
	column: 214.4,
	row: 29.2,
} as const;

/** blank.pptx with a table inserted as Insert > Table's grid does, 3 x 3 unless given: Table 1, with the cursor in its first cell. */
export async function blankWithTable(columns = 3, rows = 3): Promise<Slides> {
	const tool = await openFixture("blank.pptx");
	await tool.run("table.insert", { columns, rows });
	return tool;
}

/** The table of the object named `name` on the current slide. */
export function tableOf(tool: Slides, name = "Table 1"): SlidesTable {
	const { table } = objectNamed(tool, name);
	if (table === null || table === undefined) throw new Error(`${name} holds no table`);
	return table;
}

/** The cell at `row` and grid `column`, each from 1. */
export function cellAt(table: SlidesTable, row: number, column: number): SlidesTableCell {
	const cell = table.cells[row - 1]?.[column - 1];
	if (cell === undefined) throw new Error(`The table has no cell at row ${row}, column ${column}`);
	return cell;
}

/** A cell's text, paragraphs joined by "\n". */
export function cellText(cell: SlidesTableCell): string {
	return paragraphTexts(cell.text).join("\n");
}

/** Puts the cursor in a cell of Table 1, as a click in it does, and types `text`. */
export async function typeInCell(
	tool: Slides,
	row: number,
	column: number,
	text: string,
): Promise<void> {
	await tool.run("text.edit", { object: "Table 1", cell: [row, column] });
	await tool.run("text.type", { text });
}

/** The widths of the cells a row shows, left to right: each one's grid columns added up; covered cells show none. */
export function shownWidths(table: SlidesTable, row: number): number[] {
	return (table.cells[row - 1] ?? []).flatMap((cell, index) =>
		cell.merged
			? []
			: [
					table.columns
						.slice(index, index + cell.columnSpan)
						.reduce((sum, width) => sum + width, 0),
				],
	);
}

/** The a:tbl of the table named `name` on slide 1 of a saved presentation. */
export function savedTable(pptx: Pptx, name = "Table 1"): XmlElement {
	const slide = pptx.slides[0];
	if (slide === undefined) throw new Error("The saved presentation has no slides");
	const table = find(shapeNamed(slide, name).xml, "a:graphic/a:graphicData/a:tbl");
	if (table === undefined) throw new Error(`${name} holds no a:tbl`);
	return table;
}

/** A saved table's a:tc elements, row by row. */
export function savedRows(table: XmlElement): XmlElement[][] {
	return findAll(table, "a:tr").map((row) => findAll(row, "a:tc"));
}

/** An attribute in EMU as points. */
export function emuPoints(element: XmlElement | undefined, attribute: string): number | undefined {
	const value = element?.attributes[attribute];
	return value === undefined ? undefined : Number(value) / EMU_PER_POINT;
}

/** A saved cell's paragraphs' text. */
export function savedCellText(cell: XmlElement | undefined): string[] {
	return findAll(find(cell, "a:txBody"), "a:p").map((paragraph) =>
		descendants(paragraph, "a:t")
			.map((text) => text.text)
			.join(""),
	);
}

/** A saved cell's border line, such as a:lnL or a:lnTlToBr: its width in EMU, its dash (solid when it names none) and its fill; null when the cell has none. */
export function cellLine(
	cell: XmlElement | undefined,
	line: string,
): { width: number | undefined; dash: string; fill: string | null } | null {
	const found = find(cell, `a:tcPr/${line}`);
	if (found === undefined) return null;
	const width = found.attributes.w;
	return {
		width: width === undefined ? undefined : Number(width),
		dash: find(found, "a:prstDash")?.attributes.val ?? "solid",
		fill: fillOf(found),
	};
}

// Charts

/** blank.pptx with a chart of `type` inserted, a clustered column chart unless given, and Chart 1 selected, as a click on it does. */
export async function blankWithChart(type = "Clustered Column"): Promise<Slides> {
	const tool = await openFixture("blank.pptx");
	await tool.run("chart.insert", { type });
	await tool.run("object.select", { objects: ["Chart 1"] });
	return tool;
}

/** The chart of the object named `name` on the current slide. */
export function chartOf(tool: Slides, name = "Chart 1"): SlidesChart {
	const { chart } = objectNamed(tool, name);
	if (chart === null || chart === undefined) throw new Error(`${name} holds no chart`);
	return chart;
}

/** A presentation like chart.pptx made for the run: one Title Only slide titled with a word, holding Chart 2, a clustered column chart of one series whose data is also in an embedded workbook. */
export function makeChartDeck(values: Random): {
	file: { name: string; bytes: Uint8Array };
	categories: string[];
	series: string;
	values: number[];
} {
	const [title = "", series = "", name = ""] = words(values, 3);
	const categories = words(values, values.int(3, 6), [title, series, name]);
	const data = categories.map(() => values.int(1, 99));
	const bytes = writePptx({
		slides: [
			{
				layout: "Title Only",
				text: [[title]],
				shapes: [
					{
						name: "Chart 2",
						left: 120,
						top: 100,
						width: 720,
						height: 400,
						chart: { categories, series, values: data },
					},
				],
			},
		],
	});
	return { file: { name: `${name.toLowerCase()}.pptx`, bytes }, categories, series, values: data };
}

/** The path of the chart part that the chart named `name` on slide 1 of a saved presentation refers to. */
export function chartPart(pptx: Pptx, name = "Chart 1"): string {
	const slide = pptx.slides[0];
	if (slide === undefined) throw new Error("The saved presentation has no slides");
	const chart = find(shapeNamed(slide, name).xml, "a:graphic/a:graphicData/c:chart");
	const path = pptx.related(slide.path, chart?.attributes["r:id"] ?? "");
	if (path === undefined) throw new Error(`${name} refers to no chart part`);
	return path;
}

/** The c:chartSpace of the chart named `name` on slide 1 of a saved presentation. */
export function savedChart(pptx: Pptx, name = "Chart 1"): XmlElement {
	return pptx.xml(chartPart(pptx, name));
}

// SmartArt

/** blank.pptx with a SmartArt graphic of `layout` inserted, its Text Pane lines set to `lines` when given, and Diagram 1 selected as a whole. */
export async function blankWithSmartArt(
	layout: string,
	lines?: readonly string[],
): Promise<Slides> {
	const tool = await openFixture("blank.pptx");
	await tool.run("smartart.insert", { layout });
	if (lines !== undefined) {
		await tool.run("smartart.set-text", { diagram: "Diagram 1", text: lines.join("\n") });
	}
	await tool.run("object.select", { objects: ["Diagram 1"] });
	return tool;
}

/** The SmartArt graphic of the object named `name` on the current slide. */
export function smartartOf(tool: Slides, name = "Diagram 1"): SlidesSmartArt {
	const { smartart } = objectNamed(tool, name);
	if (smartart === null || smartart === undefined)
		throw new Error(`${name} is no SmartArt graphic`);
	return smartart;
}

/** A SmartArt shape's first paragraph: the text of its line. */
export function firstParagraph(shape: SlidesSmartArtShape): string {
	return paragraphTexts(shape.text)[0] ?? "";
}

/** Expects the graphic to show `texts` in a row of shapes from left to right (or right to left), each joined to the next by an arrow pointing that way. */
export function expectRow(
	smartart: SlidesSmartArt,
	texts: readonly string[],
	towards: "right" | "left",
): void {
	expect(lineShapes(smartart).map(firstParagraph)).toEqual(texts);
	expectArrows(smartart, towards);
}

/** The relationships of the parts the SmartArt graphic named `name` on slide 1 refers to (dgm:relIds), and of the slide's drawing part. */
export function diagramParts(
	pptx: Pptx,
	name = "Diagram 1",
): Record<"data" | "layout" | "quickStyle" | "colours" | "drawing", Relationship | undefined> {
	const slide = pptx.slides[0];
	if (slide === undefined) throw new Error("The saved presentation has no slides");
	const ids = find(shapeNamed(slide, name).xml, "a:graphic/a:graphicData/dgm:relIds")?.attributes;
	const relationships = pptx.relationships(slide.path);
	const byId = (id: string) => relationships.find((each) => each.id === ids?.[id]);
	return {
		data: byId("r:dm"),
		layout: byId("r:lo"),
		quickStyle: byId("r:qs"),
		colours: byId("r:cs"),
		drawing: relationships.find((each) => each.type.endsWith("/diagramDrawing")),
	};
}
