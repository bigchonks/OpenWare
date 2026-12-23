import { expect, test } from "vitest";
import { problemAfter, random, saveDocx, tableAt } from "./support.ts";
import {
	anyColour,
	block,
	bordersOf,
	cell,
	ownLine,
	PLAIN,
	penOf,
	placeInCell,
	reportInCell,
	type Side,
	savedCell,
	savedLine,
} from "./support-tables.ts";

test("press.table-borders.pen", async () => {
	const values = random("press.table-borders.pen");
	const { tool } = await reportInCell(values);
	const [weight, colour] = [values.pick([1.5, 2.25, 3, 4.5]), anyColour(values)];
	expect(penOf(tool)).toBe(PLAIN);
	await tool.run("table.select", { what: "table" });
	await tool.run("table.pen-weight", { weight });
	await tool.run("table.pen-colour", { colour });
	await tool.run("table.borders", { border: "outside" });
	const docx = await saveDocx(tool);
	const drawn = { val: "single", size: weight * 8, colour: colour.slice(1) };
	const grid = { val: "single", size: 4, colour: "AUTO" };
	for (const place of block([1, 3], [1, 3])) {
		const label = `row ${place.row}, column ${place.column}`;
		const line = (side: Side) => savedLine(docx, place, side);
		expect(line("top"), `${label}, top`).toEqual(place.row === 1 ? drawn : grid);
		expect(line("left"), `${label}, left`).toEqual(place.column === 1 ? drawn : grid);
	}
});

test("press.table-borders.none", async () => {
	const { tool } = await reportInCell(random("press.table-borders.none"));
	await tool.run("table.select", { what: "table" });
	await tool.run("table.borders", { border: "no-border" });
	const before = await saveDocx(tool);
	await tool.run("table.view-gridlines", { on: true });
	const after = await saveDocx(tool);
	expect(new Set(Object.values(bordersOf(tool)))).toEqual(new Set(["none"]));
	expect(tableAt(tool, 1).style).toBe("Table Grid");
	expect(tool.state().tableTools.gridlines).toBe(true);
	expect(after.text(after.main)).toBe(before.text(before.main));
});

test("press.table-borders.toggle", async () => {
	const values = random("press.table-borders.toggle");
	const [row, column] = [values.int(1, 3), values.int(1, 3)];
	const { tool } = await reportInCell(values, row, column);
	const before = bordersOf(tool);
	const saved = async () => ownLine(savedCell(await saveDocx(tool), cell(row, column)), "tl2br");
	await tool.run("table.borders", { border: "diagonal-down" });
	expect(bordersOf(tool)).toEqual({ ...before, [`${row},${column} diagonalDown`]: PLAIN });
	expect(await saved()).toMatchObject({ val: "single", size: 4 });
	await tool.run("table.borders", { border: "diagonal-down" });
	expect(bordersOf(tool)).toEqual(before);
	expect(await saved()).toBeNull();
});

test("press.table-borders.painter", async () => {
	const values = random("press.table-borders.painter");
	const [row, accent] = [values.int(1, 2), values.int(1, 6)];
	const { tool } = await reportInCell(values);
	const before = bordersOf(tool);
	await tool.run("table.border-style", {
		style: `Double solid lines, 1/2 pt, Accent ${accent}`,
	});
	await tool.run("table.paint-border", { row, column: 1, side: "bottom", count: 3 });
	expect(tool.state().tableTools.borderPainter).toBe(true);
	await tool.run("select.none");
	expect(tool.state().tableTools.borderPainter).toBe(false);
	const painted = [1, 2, 3].flatMap((column) =>
		[`${row},${column} bottom`, `${row + 1},${column} top`].map((side) => [
			side,
			`Double solid lines, 0.5 pt, Accent ${accent}`,
		]),
	);
	expect(bordersOf(tool)).toEqual({ ...before, ...Object.fromEntries(painted) });
});

test("press.table-borders.sampler", async () => {
	const values = random("press.table-borders.sampler");
	const { tool } = await reportInCell(values, 3, 3);
	const [weight, accent] = [values.pick([1, 1.5, 2.25, 3]), values.int(1, 6)];
	const [column, pen] = [values.int(1, 2), `Dotted, ${weight} pt, Accent ${accent}`];
	await tool.run("table.borders", { border: "no-border" });
	await tool.run("table.pen-style", { style: "Dotted" });
	await tool.run("table.pen-weight", { weight });
	await tool.run("table.pen-colour", { colour: `Accent ${accent}` });
	await tool.run("table.paint-border", { row: 1, column, side: "bottom" });
	// Another pen, so that only the sampler can bring the first one back.
	await tool.run("table.border-style", { style: "Single solid line, 1/2 pt, Text 1" });
	await tool.run("table.border-painter", { on: false });
	await placeInCell(tool, 2, 2);
	await tool.run("table.border-sampler", { row: 1, column, side: "bottom" });
	expect(penOf(tool)).toBe(pen);
	expect(tool.state().tableTools.borderPainter).toBe(true);
	const bare = { row: 3, column: 3, side: "bottom" };
	expect(await problemAfter(tool, () => tool.run("table.border-sampler", bare))).toBe(
		"There is no border there.",
	);
	expect(penOf(tool)).toBe(pen);
});
