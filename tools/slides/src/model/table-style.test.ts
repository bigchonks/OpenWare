// @vitest-environment node
import { beforeEach, expect, it } from "vitest";
import { createSession } from "../headless.ts";
import { TABLE_STYLES } from "./table-styles.ts";

let session: ReturnType<typeof createSession>;

const table = () => session.state().slides[0]?.objects.at(-1)?.table;
const cell = (row: number, column: number) => table()?.cells[row - 1]?.[column - 1];
const steps = () => session.state().history.undo.length;

beforeEach(async () => {
	session = createSession();
	await session.run("file.new");
	await session.run("table.insert", { columns: 3, rows: 4 });
});

it("offers 74 different styles", () => {
	expect(TABLE_STYLES).toHaveLength(74);
	expect(new Set(TABLE_STYLES.map(({ id }) => id)).size).toBe(74);
});

it.each(TABLE_STYLES)("gives a table the style $name", async ({ name }) => {
	await session.run("table.style", { style: name });
	expect(table()?.style).toBe(name);
});

it("draws the parts of a style", async () => {
	await session.run("table.style", { style: "Medium Style 4 - Accent 2" });
	expect(cell(2, 1)?.borders.left).toMatchObject({ kind: "solid", width: 1 });
	expect(cell(1, 1)?.fill).toEqual(cell(3, 1)?.fill);
	expect(cell(2, 1)?.fill).not.toEqual(cell(3, 1)?.fill);
	await session.run("table.style", { style: "Themed Style 1 - Accent 1" });
	expect(cell(3, 1)?.fill.kind).toBe("none");
	expect(cell(1, 1)?.fill.kind).toBe("solid");
});

it("lets the closer part of a style give the line that two cells share", async () => {
	await session.run("table.style", { style: "Light Style 2 - Accent 1" });
	await session.run("table.total-row", { on: true });
	// The double line above the last row lies on a row that no band covers, too.
	expect(cell(4, 1)?.borders.top.width).toBe(4);
	expect(cell(3, 1)?.borders.bottom).toEqual(cell(4, 1)?.borders.top);
});

it("clears the style, which leaves the cells bare", async () => {
	await session.run("table.clear-style");
	expect(table()?.style).toBe("No Style, No Grid");
	expect(cell(1, 1)?.fill.kind).toBe("none");
	await session.run("edit.undo");
	expect(table()?.style).toBe("Medium Style 2 - Accent 1");
});

it("changes nothing for a style there is not, or without a table", async () => {
	const before = steps();
	for (const style of ["", "Sparkly", 1e9, null, {}, []]) {
		await expect(session.run("table.style", { style })).rejects.toThrow();
	}
	await expect(session.run("table.style")).rejects.toThrow();
	expect(steps()).toBe(before);
	await session.run("select.none");
	await session.run("select.none");
	expect(session.state().disabled).toEqual(
		expect.arrayContaining(["table.style", "table.clear-style", "table.shadow", "table.shading"]),
	);
});
