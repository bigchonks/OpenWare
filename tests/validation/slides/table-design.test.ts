import { expect, test } from "vitest";
import { find, findAll, numbers, type Pptx, random, savePptx, textIn } from "./support.ts";
import {
	blankWithTable,
	cellAt,
	cellLine,
	fillOf,
	isOn,
	savedRows,
	savedTable,
	tableOf,
} from "./support-tables.ts";

const SIDES = ["a:lnL", "a:lnR", "a:lnT", "a:lnB"];

const styleId = (pptx: Pptx) => textIn(find(savedTable(pptx), "a:tblPr/a:tableStyleId")).trim();

/** Every part but the document properties, which hold the time of saving, as text. */
const partsOf = (pptx: Pptx) =>
	Object.fromEntries(
		pptx.paths
			.filter((path) => !path.startsWith("docProps/"))
			.map((path) => [path, pptx.text(path)]),
	);

test("slides.table-design.options", async () => {
	const tool = await blankWithTable();
	expect(tableOf(tool).options).toEqual({
		headerRow: true,
		totalRow: false,
		bandedRows: true,
		firstColumn: false,
		lastColumn: false,
		bandedColumns: false,
	});
	await tool.run("table.header-row", { on: false });
	const plain = tableOf(tool);
	await tool.run("table.total-row", { on: true });
	await tool.run("table.first-column", { on: true });
	const table = tableOf(tool);
	expect(cellAt(table, 3, 2).fill, "the last row drawn apart").not.toEqual(
		cellAt(plain, 3, 2).fill,
	);
	expect(cellAt(plain, 2, 1).fill).toEqual(cellAt(plain, 2, 2).fill);
	expect(cellAt(table, 2, 1).fill, "the first column drawn apart").not.toEqual(
		cellAt(table, 2, 2).fill,
	);
	const properties = find(savedTable(await savePptx(tool)), "a:tblPr")?.attributes ?? {};
	expect(
		[properties.lastRow, properties.firstCol, properties.bandRow, properties.firstRow].map(isOn),
	).toEqual([true, true, true, false]);
});

test("slides.table-design.styles", async () => {
	const grid = "{5940675A-B579-460E-94D1-54222C63F5DA}";
	const tool = await blankWithTable();
	await tool.run("table.style", { style: "No Style, Table Grid" });
	const first = await savePptx(tool);
	expect(styleId(first)).toBe(grid);
	const styles = first.related(first.main, "tableStyles");
	expect(styles, "the presentation's tableStyles.xml").toBeDefined();
	const defined = findAll(first.xml(styles ?? ""), "a:tblStyle").map(
		(style) => style.attributes.styleId,
	);
	expect(defined).toContain(grid);
	await tool.run("table.clear-style");
	expect(styleId(await savePptx(tool))).toBe("{2D5ABB26-0587-4C30-8999-92F81FD0307C}");
	const drawn = tableOf(tool).cells.flatMap((cells) =>
		cells.map((cell) => [cell.fill.kind, ...Object.values(cell.borders).map((line) => line.kind)]),
	);
	expect(drawn).toEqual(Array(9).fill(["none", "none", "none", "none", "none"]));
});

test("slides.table-design.shading", async () => {
	const values = random("slides.table-design.shading");
	const [row, accent] = [values.int(1, 3), values.int(1, 6)];
	const tool = await blankWithTable();
	await tool.run("table.select-cells", { table: "Table 1", row, column: 1, toColumn: 3 });
	await tool.run("table.shading", { colour: `Accent ${accent}` });
	const fills = async () =>
		savedRows(savedTable(await savePptx(tool))).map((cells) =>
			cells.map((cell) => fillOf(find(cell, "a:tcPr"))),
		);
	const expected = (fill: string) =>
		numbers(1, 3).map((each) => Array(3).fill(each === row ? fill : null));
	expect(await fills()).toEqual(expected(`solid accent${accent}`));
	await tool.run("table.shading", { colour: "none" });
	expect(await fills()).toEqual(expected("none"));
});

test("slides.table-design.borders", async () => {
	const values = random("slides.table-design.borders");
	const weight = values.pick([0.25, 0.5, 0.75, 1.5, 2.25, 3, 4.5, 6]);
	const hex = numbers(1, 6)
		.map(() => values.pick([..."0123456789ABCDEF"]))
		.join("");
	const tool = await blankWithTable();
	await tool.run("table.select-table");
	const { pen } = tool.state().tableTools;
	expect([pen.style, pen.weight, pen.colour.theme]).toEqual(["Solid line", 1, "Text 1"]);
	await tool.run("table.pen-weight", { weight });
	await tool.run("table.pen-colour", { colour: `#${hex}` });
	await tool.run("table.borders", { border: "all" });
	const lines = savedRows(savedTable(await savePptx(tool))).flatMap((cells) =>
		cells.map((cell) => SIDES.map((side) => cellLine(cell, side))),
	);
	const line = { width: weight * 12_700, dash: "solid", fill: `solid ${hex}` };
	expect(lines).toEqual(Array(9).fill(SIDES.map(() => line)));
});

test("slides.table-design.no-border", async () => {
	const tool = await blankWithTable();
	await tool.run("table.select-table");
	await tool.run("table.borders", { border: "no-border" });
	const first = await savePptx(tool);
	const lines = savedRows(savedTable(first)).flatMap((cells) =>
		cells.map((cell) => SIDES.map((side) => cellLine(cell, side)?.fill ?? null)),
	);
	expect(lines).toEqual(Array(9).fill(["none", "none", "none", "none"]));
	expect(tool.state().tableTools.gridlines).toBe(true);
	await tool.run("table.view-gridlines", { on: false });
	expect(tool.state().tableTools.gridlines).toBe(false);
	expect(partsOf(await savePptx(tool))).toEqual(partsOf(first));
});

test("slides.table-design.effects", async () => {
	const values = random("slides.table-design.effects");
	const [row, column] = [values.int(1, 3), values.int(1, 3)];
	const tool = await blankWithTable();
	await tool.run("text.edit", { object: "Table 1", cell: [row, column] });
	await tool.run("table.cell-bevel", { bevel: "Round" });
	await tool.run("table.shadow", { shadow: "Offset: Bottom" });
	const table = savedTable(await savePptx(tool));
	const bevels = savedRows(table).map((cells) =>
		cells.map((cell) => {
			const bevel = find(cell, "a:tcPr/a:cell3D/a:bevel");
			return bevel === undefined ? null : (bevel.attributes.prst ?? "circle");
		}),
	);
	expect(bevels).toEqual(
		numbers(1, 3).map((each) =>
			numbers(1, 3).map((other) => (each === row && other === column ? "circle" : null)),
		),
	);
	expect(find(table, "a:tblPr/a:effectLst/a:outerShdw")).toBeDefined();
});
