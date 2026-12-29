// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";

let tool: ReturnType<typeof createSession>;

beforeEach(async () => {
	tool = createSession();
	await tool.run("file.new");
	await tool.run("table.insert", { columns: 3, rows: 3 });
});

const object = () => {
	const found = tool.state().slides[0]?.objects.find(({ kind }) => kind === "table");
	if (!found?.table) throw new Error("There is no table");
	return { ...found, ...found.table };
};
const cell = (row: number, column: number) => object().cells[row - 1]?.[column - 1];
const select = (row: number, column: number, toRow: number, toColumn: number) =>
	tool.run("table.select-cells", { table: object().name, row, column, toRow, toColumn });
const selectTable = () => tool.run("object.select", { objects: [object().name] });
const rounded = (lengths: readonly number[]) => lengths.map((length) => Math.round(length));

describe("sizes", () => {
	it("sizes every row and column of the selected cells in one step", async () => {
		await select(1, 1, 2, 2);
		const steps = tool.state().history.undo.length;
		await tool.run("table.cell-size", { height: 50, width: 100 });
		expect(rounded(object().rows)).toEqual([50, 50, 29]);
		expect(rounded(object().columns)).toEqual([100, 100, 214]);
		expect(object().height).toBeCloseTo(129.2, 1);
		expect(tool.state().history.undo).toHaveLength(steps + 1);
		expect(tool.state().selection.cells).toHaveLength(4);
	});

	it("evens out the selected rows alone, or all while only the cursor is in a cell", async () => {
		await tool.run("table.cell-size", { height: 60 });
		await select(1, 1, 2, 1);
		await tool.run("table.distribute-rows");
		expect(rounded(object().rows)).toEqual([45, 45, 29]);
		await tool.run("text.edit", { object: object().name, cell: [1, 1] });
		await tool.run("table.distribute-rows");
		expect(rounded(object().rows)).toEqual([39, 39, 39]);
	});

	it("keeps the rows as high as their text as the whole table is made lower", async () => {
		await selectTable();
		const { height } = object();
		await tool.run("table.size", { height: 10 });
		expect(object().height).toBeCloseTo(height, 1);
		expect(tool.state().selection.objects).toEqual([object().name]);
	});

	it("leaves a row of turned text room for its margins and a letter", async () => {
		await select(1, 1, 1, 3);
		await tool.run("table.text-direction", { direction: "rotate-270" });
		await tool.run("table.cell-size", { height: 0 });
		expect(object().rows[0]).toBeCloseTo(25.2, 1);
	});
});

describe("cells", () => {
	it("makes a row higher for larger margins", async () => {
		await tool.run("table.cell-margins", { margins: "wide", bottom: 30 });
		expect(cell(1, 1)?.margins).toEqual({ left: 10.8, right: 10.8, top: 10.8, bottom: 30 });
		expect(object().rows[0]).toBeGreaterThan(60);
	});

	it("aligns every paragraph of the cursor's cell", async () => {
		await tool.run("text.type", { text: "One\nTwo" });
		await tool.run("table.align-text", { align: "right" });
		await tool.run("table.align-vertical", { align: "middle" });
		expect(cell(1, 1)).toMatchObject({ align: "right", vertical: "middle" });
		expect(cell(1, 2)).toMatchObject({ align: "left", vertical: "top" });
	});

	it("needs cells, which a table selected as an object does not give", async () => {
		await selectTable();
		const { disabled } = tool.state();
		expect(disabled).toEqual(
			expect.arrayContaining(["table.cell-size", "table.cell-margins", "table.align-text"]),
		);
		expect(disabled).not.toContain("table.size");
		expect(disabled).not.toContain("table.distribute-columns");
	});
});

it("answers bad input with a problem and changes nothing", async () => {
	const before = object();
	const calls: readonly [string, Record<string, unknown>][] = [
		["table.cell-size", {}],
		["table.cell-size", { height: 1e12 }],
		["table.cell-size", { width: Number.NaN }],
		["table.size", {}],
		["table.size", { width: -1 }],
		["table.size", { width: 90_000, height: 90_000, lockAspectRatio: "yes" }],
		["table.cell-margins", {}],
		["table.cell-margins", { margins: "huge" }],
		["table.cell-margins", { left: 1585 }],
		["table.align-text", {}],
		["table.align-vertical", { align: "left" }],
		["table.text-direction", { direction: 90 }],
	];
	for (const [command, args] of calls) {
		await expect(tool.run(command, args), command).rejects.toThrow();
	}
	expect(object()).toEqual(before);
});
