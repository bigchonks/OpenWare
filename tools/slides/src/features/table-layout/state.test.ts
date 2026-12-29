// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";

let tool: ReturnType<typeof createSession>;

beforeEach(async () => {
	tool = createSession();
	await tool.run("file.new");
	await tool.run("table.insert", { columns: 3, rows: 3 });
});

const object = () => tool.state().slides[0]?.objects.find(({ kind }) => kind === "table");
const table = () => {
	const found = object();
	if (!found?.table) throw new Error("There is no table");
	return { ...found, ...found.table };
};
const edit = (row: number, column: number) =>
	tool.run("text.edit", { object: table().name, cell: [row, column] });
const select = (row: number, column: number, toRow: number, toColumn: number) =>
	tool.run("table.select-cells", { table: table().name, row, column, toRow, toColumn });
const type = async (row: number, column: number, text: string) => {
	await edit(row, column);
	await tool.run("text.type", { text });
};

/** Each cell of the table as its text, with the rows and columns it spans where those are more than one, or - where another covers it. */
const drawn = () =>
	table().cells.map((row) =>
		row.map(({ text, merged, rowSpan, columnSpan }) => {
			if (merged) return "-";
			const typed = text.paragraphs.map(({ runs }) => runs.map((run) => run.text).join(""));
			const span = rowSpan * columnSpan === 1 ? "" : `${rowSpan}x${columnSpan}`;
			return `${typed.join("|")}${span}`;
		}),
	);

describe("inserting rows and columns", () => {
	it("adds as many as are selected and keeps the same cells selected", async () => {
		await type(2, 2, "B");
		await select(2, 1, 3, 2);
		await tool.run("table.insert-row-above");
		expect(drawn().map((row) => row[1])).toEqual(["", "", "", "B", ""]);
		expect(tool.state().selection.cells).toHaveLength(4);
		expect(tool.state().selection.cells[0]).toEqual({ row: 4, column: 1 });
	});

	it("adds one at the edge of a table selected as an object, which stays selected", async () => {
		await type(1, 1, "A");
		await type(3, 3, "Z");
		await tool.run("object.select", { objects: [table().name] });
		await tool.run("table.insert-row-above");
		await tool.run("table.insert-column-right");
		expect(drawn()[1]).toEqual(["A", "", "", ""]);
		expect(drawn()[3]).toEqual(["", "", "Z", ""]);
		expect(tool.state().selection).toMatchObject({ objects: [table().name], editing: null });
		expect(tool.state().disabled).toContain("table.delete-rows");
	});

	it("widens a merged cell across the edge, and merges added cells like those beside them", async () => {
		await select(1, 1, 2, 1);
		await tool.run("table.merge-cells");
		await select(1, 2, 1, 3);
		await tool.run("table.merge-cells");
		await tool.run("table.insert-row-below");
		expect(drawn()).toEqual([
			["3x1", "1x2", "-"],
			["-", "1x2", "-"],
			["-", "", ""],
			["", "", ""],
		]);
	});

	it("is one step that Undo takes back and that is kept in the file", async () => {
		await tool.run("table.insert-column-left");
		const { slides, history } = tool.state();
		expect(history.undo[0]).toBe("Insert Column Left");
		await tool.open([await tool.save()]);
		expect(tool.state().slides).toEqual(slides);
	});
});

describe("deleting rows and columns", () => {
	it("shortens the merged cells across them and goes on in a cell nearby", async () => {
		await type(1, 1, "A");
		await select(1, 1, 3, 1);
		await tool.run("table.merge-cells");
		await edit(3, 2);
		await tool.run("table.delete-rows");
		expect(drawn()).toEqual([
			["A2x1", "", ""],
			["-", "", ""],
		]);
		expect(tool.state().selection.cell).toEqual({ row: 2, column: 2 });
	});

	it("deletes the table with its last row", async () => {
		await tool.run("table.select-table");
		await tool.run("table.delete-rows");
		expect(object()).toBeUndefined();
		expect(tool.state().menus).not.toContain("Table");
		await tool.run("edit.undo");
		expect(table().rows).toHaveLength(3);
	});
});

describe("merging and splitting cells", () => {
	it("merges whole cells, skipping empty ones, and gives them back", async () => {
		await type(1, 1, "A");
		await type(2, 2, "B\nC");
		await select(1, 1, 2, 2);
		await tool.run("table.merge-cells");
		expect(drawn()[0]).toEqual(["A|B|C2x2", "-", ""]);
		expect(tool.state().selection.cell).toEqual({ row: 1, column: 1 });
		await tool.run("table.split-cells", { columns: 2, rows: 2 });
		expect(drawn()).toEqual([
			["A|B|C", "", ""],
			["", "", ""],
			["", "", ""],
		]);
	});

	it("takes in a merged cell that reaches into the selected block", async () => {
		await select(1, 2, 1, 3);
		await tool.run("table.merge-cells");
		await select(1, 1, 2, 2);
		await tool.run("table.merge-cells");
		expect(drawn()).toEqual([
			["2x3", "-", "-"],
			["-", "-", "-"],
			["", "", ""],
		]);
	});

	it("divides a column only as often as a merged cell needs", async () => {
		await select(1, 1, 1, 2);
		await tool.run("table.merge-cells");
		const { width } = table();
		await tool.run("table.split-cells", { columns: 3 });
		expect(drawn()).toEqual([
			["", "", "", ""],
			["", "1x2", "-", ""],
			["", "1x2", "-", ""],
		]);
		expect(table().width).toBeCloseTo(width, 3);
	});

	it("splits every selected cell and selects what they became", async () => {
		await select(1, 1, 2, 1);
		await tool.run("table.split-cells", { columns: 2, rows: 2 });
		expect(drawn()).toEqual([
			["", "", "2x1", "2x1"],
			["", "", "-", "-"],
			["", "", "2x1", "2x1"],
			["", "", "-", "-"],
			["1x2", "-", "", ""],
		]);
		expect(tool.state().selection.cells).toHaveLength(8);
	});

	it("changes nothing for one column and one row", async () => {
		const { history } = tool.state();
		await tool.run("table.split-cells", { columns: 1, rows: 1 });
		expect(tool.state().history.undo).toEqual(history.undo);
	});

	it("refuses to make more cells than a table can have", async () => {
		await tool.run("table.split-cells", { columns: 75, rows: 1 });
		expect(table().columns).toHaveLength(77);
		await tool.run("table.select-table");
		const { slides } = tool.state();
		await expect(tool.run("table.split-cells", { columns: 1, rows: 75 })).rejects.toThrow(
			"at most",
		);
		await expect(tool.run("table.split-cells", { columns: 1e9 })).rejects.toThrow("75");
		expect(tool.state().slides).toEqual(slides);
	});
});
