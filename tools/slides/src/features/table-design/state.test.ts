// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { currentSlide } from "../../model/document.ts";
import { selectObjects } from "../../model/object-selection.ts";

let session: ReturnType<typeof createSession>;

const options = () => session.state().slides[0]?.objects.at(-1)?.table?.options;

const object = () => currentSlide()?.objects.at(-1);
const cell = (row: number, column: number) => object()?.table?.cells[row - 1]?.[column - 1];
const steps = () => session.state().history.undo.length;
const kinds = (row: number, column: number) =>
	Object.fromEntries(
		Object.entries(cell(row, column)?.borders ?? {}).map(([side, { kind }]) => [side, kind]),
	);

async function select(row: number, column: number, toRow = row, toColumn = column) {
	await session.run("table.select-cells", { row, column, toRow, toColumn });
}

beforeEach(async () => {
	session = createSession();
	await session.run("file.new");
	await session.run("table.insert", { columns: 3, rows: 3 });
});

it("turns each option of a table's style on and off", async () => {
	const before = options();
	expect(before).toMatchObject({ headerRow: true, bandedRows: true, totalRow: false });
	for (const [command, option] of [
		["table.header-row", "headerRow"],
		["table.total-row", "totalRow"],
		["table.banded-rows", "bandedRows"],
		["table.first-column", "firstColumn"],
		["table.last-column", "lastColumn"],
		["table.banded-columns", "bandedColumns"],
	] as const) {
		await session.run(command);
		expect(options(), command).toEqual({ ...before, [option]: !before?.[option] });
		await session.run(command, { on: before?.[option] });
		expect(options(), command).toEqual(before);
	}
});

it("changes nothing for an option that is so already, or for bad input", async () => {
	const steps = session.state().history.undo.length;
	await session.run("table.header-row", { on: true });
	await expect(session.run("table.header-row", { on: 1e12 })).rejects.toThrow();
	expect(session.state().history.undo).toHaveLength(steps);
	// Leaves the cell first, then the table.
	await session.run("select.none");
	await session.run("select.none");
	expect(session.state().disabled).toContain("table.header-row");
});

describe("on the cells of a table without a style", () => {
	beforeEach(() => session.run("table.clear-style"));

	it("shades the selected cells with a colour, a gradient, a texture or nothing", async () => {
		await select(2, 1, 2, 2);
		await session.run("table.shading", { colour: "Accent 2" });
		expect([cell(2, 1), cell(2, 2), cell(2, 3)].map((each) => each?.fill.kind)).toEqual([
			"solid",
			"solid",
			"none",
		]);
		await session.run("table.shading", { gradient: "Linear Down" });
		expect(cell(2, 1)?.fill.kind).toBe("gradient");
		await session.run("table.shading", { texture: "Oak" });
		expect(cell(2, 2)?.fill.kind).toBe("picture");
		await session.run("table.shading", { colour: "none" });
		expect(cell(2, 2)?.fill.kind).toBe("none");
	});

	it("shades nothing once the cells are left while a texture loads", async () => {
		await session.run("shape.draw", { shape: "Rectangle", x: 0, y: 0, toX: 90, toY: 90 });
		const shape = object();
		const table = currentSlide()?.objects.find(({ kind }) => kind === "table");
		await session.run("text.edit", { object: table?.name, cell: [1, 1] });
		const shading = session.run("table.shading", { texture: "Oak" });
		selectObjects([shape?.name ?? ""]);
		await shading;
		expect(object()?.source).toEqual(shape?.source);
	});

	it("draws borders with the pen around and inside the selected cells", async () => {
		await select(1, 1, 2, 2);
		await session.run("table.pen-style", { style: "Dashed" });
		await session.run("table.pen-weight", { weight: 3 });
		await session.run("table.borders", { border: "outside" });
		expect(kinds(1, 1)).toEqual({ left: "solid", right: "none", top: "solid", bottom: "none" });
		expect(cell(1, 1)?.borders.left.width).toBe(3);
		// The cells beside show the border they share.
		expect(kinds(1, 3).left).toBe("solid");
		expect(kinds(3, 1).top).toBe("solid");
		await session.run("table.borders", { border: "inside" });
		expect(kinds(1, 1)).toEqual({ left: "solid", right: "solid", top: "solid", bottom: "solid" });
		await session.run("table.borders", { border: "no-border" });
		expect(kinds(1, 1)).toEqual({ left: "none", right: "none", top: "none", bottom: "none" });
		expect(kinds(1, 3).left).toBe("none");
	});

	it("draws one side, the lines inside and the diagonals", async () => {
		await select(1, 1, 3, 3);
		await session.run("table.borders", { border: "bottom" });
		expect([kinds(3, 2).bottom, kinds(2, 2).bottom]).toEqual(["solid", "none"]);
		await session.run("table.borders", { border: "inside-vertical" });
		expect(kinds(2, 2)).toEqual({ left: "solid", right: "solid", top: "none", bottom: "none" });
		await session.run("table.borders", { border: "inside-horizontal" });
		expect(kinds(2, 2)).toEqual({ left: "solid", right: "solid", top: "solid", bottom: "solid" });
		await session.run("table.borders", { border: "diagonal-down" });
		expect(cell(2, 2)?.diagonals.down.kind).toBe("solid");
		expect(cell(2, 2)?.diagonals.up.kind).toBe("none");
	});

	it("draws the borders of merged cells at the edges of all they cover", async () => {
		await select(1, 1, 2, 2);
		await session.run("table.merge-cells");
		await session.run("table.borders", { border: "right" });
		expect(kinds(1, 1).right).toBe("solid");
		expect([kinds(1, 3).left, kinds(2, 3).left]).toEqual(["solid", "solid"]);
	});

	it("keeps the pen until it changes, without a step to undo", async () => {
		const before = steps();
		await session.run("table.pen-colour", { colour: "Accent 3" });
		await session.run("table.pen-weight", { weight: 0.25 });
		await session.run("table.view-gridlines");
		const { pen, gridlines } = session.state().tableTools;
		expect([pen.style, pen.weight, pen.colour.theme]).toEqual(["Solid line", 0.25, "Accent 3"]);
		expect(gridlines).toBe(false);
		expect(steps()).toBe(before);
	});

	it("bevels the cell and gives the table a shadow and a reflection, and takes them off", async () => {
		await session.run("text.edit", { object: object()?.name, cell: [2, 2] });
		await session.run("table.cell-bevel", { bevel: "Round" });
		expect(cell(2, 2)?.bevel).not.toBeNull();
		expect(cell(1, 1)?.bevel).toBeNull();
		await session.run("table.shadow", { shadow: "Offset: Bottom" });
		await session.run("table.reflection", { reflection: "Tight Reflection: Touching" });
		expect(object()?.effects.shadow).toBeTruthy();
		expect(object()?.effects.reflection).toBeTruthy();
		await session.run("table.shadow", { shadow: "No Shadow" });
		await session.run("table.reflection", { reflection: "No Reflection" });
		await session.run("table.cell-bevel", { bevel: "No Bevel" });
		expect(object()?.effects.shadow).toBeFalsy();
		expect(object()?.effects.reflection).toBeFalsy();
		expect(cell(2, 2)?.bevel).toBeNull();
	});

	it("changes nothing for bad input", async () => {
		await select(1, 1);
		const before = steps();
		const bad = [1e9, null, -1, "", 0, {}, [], true, "Sparkly"];
		for (const [command, name] of [
			["table.shading", "colour"],
			["table.shading", "gradient"],
			["table.shading", "texture"],
			["table.borders", "border"],
			["table.pen-style", "style"],
			["table.pen-weight", "weight"],
			["table.pen-colour", "colour"],
			["table.cell-bevel", "bevel"],
			["table.shadow", "shadow"],
			["table.reflection", "reflection"],
		] as const) {
			for (const value of bad) {
				await expect(session.run(command, { [name]: value }), command).rejects.toThrow();
			}
			await expect(session.run(command), command).rejects.toThrow();
		}
		expect(steps()).toBe(before);
		expect(session.state().tableTools.pen).toMatchObject({ style: "Solid line", weight: 1 });
	});
});
