// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";

let tool: ReturnType<typeof createSession>;

beforeEach(async () => {
	tool = createSession();
	await tool.run("file.new");
	await tool.run("table.insert", { columns: 3, rows: 3 });
});

const table = () => {
	const found = tool.state().slides[0]?.objects.find(({ kind }) => kind === "table");
	if (!found?.table) throw new Error("There is no table");
	return { ...found, ...found.table };
};
const textAt = (row: number, column: number) =>
	table()
		.cells[row - 1]?.[column - 1]?.text.paragraphs.map(({ runs }) =>
			runs.map(({ text }) => text).join(""),
		)
		.join("\n");
const edit = (row: number, column: number) =>
	tool.run("text.edit", { object: table().name, cell: [row, column] });
const select = (row: number, column: number, toRow: number, toColumn: number) =>
	tool.run("table.select-cells", { table: table().name, row, column, toRow, toColumn });

describe("the table commands", () => {
	it("draws a new table in its style", () => {
		const [header, banded] = [table().cells[0]?.[0], table().cells[1]?.[1]];
		expect(header?.fill.colour?.theme).toBe("Accent 1");
		expect(header?.text.paragraphs[0]?.end).toMatchObject({ bold: true, size: 18 });
		expect(header?.text.paragraphs[0]?.end.colour.theme).toBe("Background 1");
		expect(header?.borders.bottom.width).toBe(3);
		expect(banded?.borders.top).toEqual(header?.borders.bottom);
		expect(banded?.text.paragraphs[0]?.end).toMatchObject({ bold: false });
		expect(banded?.fill).not.toEqual(table().cells[2]?.[1]?.fill);
	});

	it("keeps the table in the file", async () => {
		await tool.run("text.type", { text: "Name" });
		const before = tool.state().slides;
		await tool.open([await tool.save()]);
		expect(tool.state().slides).toEqual(before);
	});

	it("moves through the cells and adds one row after the last, which Undo takes back", async () => {
		await tool.run("table.previous-cell");
		expect(tool.state().selection.cell).toEqual({ row: 1, column: 1 });
		await edit(3, 3);
		await tool.run("table.next-cell");
		expect(table().rows).toHaveLength(4);
		expect(tool.state().selection.cell).toEqual({ row: 4, column: 1 });
		await tool.run("edit.undo");
		expect(table().rows).toHaveLength(3);
		expect(tool.state().selection.cell).toEqual({ row: 3, column: 3 });
	});

	it("formats and empties the selected cells alone", async () => {
		await edit(2, 1);
		await tool.run("text.type", { text: "One" });
		await edit(3, 2);
		await tool.run("text.type", { text: "Two" });
		await edit(3, 3);
		await tool.run("text.type", { text: "Three" });
		await select(3, 2, 2, 1);
		expect(tool.state().selection.cells).toHaveLength(4);
		await tool.run("text.italic");
		const isItalic = (row: number, column: number) =>
			table().cells[row - 1]?.[column - 1]?.text.paragraphs[0]?.end.italic;
		expect([isItalic(2, 1), isItalic(3, 2), isItalic(3, 3)]).toEqual([true, true, false]);
		await tool.run("text.align-text", { position: "bottom" });
		expect(table().cells[1]?.[0]?.vertical).toBe("bottom");
		await tool.run("text.delete");
		expect([textAt(2, 1), textAt(3, 2), textAt(3, 3)]).toEqual(["", "", "Three"]);
		await tool.run("text.type", { text: "New" });
		expect(textAt(3, 2)).toBe("New");
		expect(tool.state().selection.cells).toEqual([]);
	});

	it("copies the text of the selected cells", async () => {
		await tool.run("text.type", { text: "One" });
		await edit(2, 1);
		await tool.run("text.type", { text: "Two" });
		await select(1, 1, 2, 1);
		await tool.run("edit.copy");
		await edit(3, 3);
		await tool.run("edit.paste");
		expect(textAt(3, 3)).toBe("One\nTwo");
	});

	it("makes a row higher for text that no longer fits in it", async () => {
		const [low = 0] = table().rows;
		await tool.run("text.type", { text: "First\nSecond" });
		expect(table().rows[0]).toBeGreaterThan(low * 1.5);
		expect(table().rows[1]).toBe(low);
		expect(table().height).toBeCloseTo(
			table().rows.reduce((sum, row) => sum + row, 0),
			3,
		);
		await tool.run("edit.undo");
		expect(table().rows[0]).toBe(low);
	});

	it("resizes the columns and rows with the table", async () => {
		await tool.run("object.select", { objects: [table().name] });
		const { left, top, width, height } = table();
		await tool.run("object.resize", {
			handle: "bottom-right",
			toX: left + width / 2,
			toY: top + height * 2,
		});
		expect(table().columns[0]).toBeCloseTo(width / 6, 1);
		expect(table().rows[0]).toBeCloseTo((height * 2) / 3, 1);
	});

	it("starts at the first cell and tells of its menu while the table is selected", async () => {
		await tool.run("object.select", { objects: [table().name] });
		expect(tool.state().selection.cell).toBeNull();
		expect(tool.state().menus).toContain("Table");
		expect(tool.state().disabled).toContain("table.next-cell");
		await tool.run("text.edit");
		expect(tool.state().selection.cell).toEqual({ row: 1, column: 1 });
		await tool.run("object.select", { objects: [] });
		expect(tool.state().menus).not.toContain("Table");
	});

	it("answers bad arguments with a problem and changes nothing", async () => {
		const { problem: _, ...before } = tool.state();
		const { name } = table();
		const calls: [string, Record<string, unknown>][] = [
			["table.insert", { columns: 76 }],
			["table.insert", { rows: 1.5 }],
			["table.insert", { rows: null }],
			["table.select-cells", {}],
			["table.select-cells", { table: "Title 1", row: 1, column: 1 }],
			["table.select-cells", { table: name, row: 4, column: 1 }],
			["table.select-cells", { table: name, row: 1, column: 1, toColumn: 1e9 }],
			["text.edit", { object: name, cell: [0, 1] }],
			["text.edit", { object: name, cell: "1,1" }],
			["text.edit", { object: "Title 1", cell: [1, 1] }],
		];
		for (const [command, args] of calls) {
			await expect(tool.run(command, args), command).rejects.toThrow();
			const { problem, ...after } = tool.state();
			expect(problem).not.toBeNull();
			expect(after).toEqual(before);
		}
	});
});
