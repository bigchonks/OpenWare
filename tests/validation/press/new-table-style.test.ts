import { expect, test } from "vitest";
import {
	descendants,
	dialogSettings,
	expectSettings,
	find,
	isOn,
	type Press,
	placeAtEnd,
	problemAfter,
	random,
	saveDocx,
	styleNamed,
	tableAt,
	tableCount,
	word,
} from "./support.ts";
import { anyColour, fillOf, ownFills, reportInCell } from "./support-tables.ts";

/** Makes a table style based on Table Grid whose header row is bold and filled with an accent, for the cursor's table. */
async function makeStyle(tool: Press, name: string, accent: number): Promise<void> {
	const formats = [{ part: "Header row", bold: true, fill: `Accent ${accent}` }];
	await tool.run("table.new-style", { name, basedOn: "Table Grid", formats });
}

test("press.new-table-style.new", async () => {
	const values = random("press.new-table-style.new");
	const { tool } = await reportInCell(values);
	const [name, accent] = [word(values), values.int(1, 6)];
	await makeStyle(tool, name, accent);
	expect(tableAt(tool, 1).style).toBe(name);
	const docx = await saveDocx(tool);
	const style = styleNamed(docx, name);
	expect(style.type).toBe("table");
	expect(find(style.xml, "w:basedOn")?.attributes["w:val"]).toBe("TableGrid");
	expect(tableAt(docx, 1).styleId).toBe(style.id);
	const header = descendants(style.xml, "w:tblStylePr").find(
		(part) => part.attributes["w:type"] === "firstRow",
	);
	expect(isOn(find(header, "w:rPr/w:b"))).toBe(true);
	expect(fillOf(find(header, "w:tcPr/w:shd"))).toBe(`accent${accent}`);
});

test("press.new-table-style.modify", async () => {
	const values = random("press.new-table-style.modify");
	const { tool } = await reportInCell(values);
	const [style, fill] = [word(values), anyColour(values)];
	await makeStyle(tool, style, values.int(1, 6));
	await tool.run("table.modify-style", { style, formats: [{ part: "Header row", fill }] });
	const fills = tableAt(tool, 1).rows[0]?.cells.map((each) => each.fill?.hex);
	expect(fills).toEqual([fill, fill, fill]);
	const saved = ownFills(tableAt(await saveDocx(tool), 1));
	expect(saved[0]).toEqual([null, null, null]);
});

test("press.new-table-style.delete", async () => {
	const values = random("press.new-table-style.delete");
	const { tool } = await reportInCell(values);
	const style = word(values);
	await makeStyle(tool, style, values.int(1, 6));
	expect(tool.state().tableStyles).toContain(style);
	await tool.run("table.delete-style", { style });
	expect(tableAt(tool, 1).style).toBe("Table Normal");
	expect(tool.state().tableStyles).not.toContain(style);
	const builtIn = { style: "Table Grid" };
	expect(await problemAfter(tool, () => tool.run("table.delete-style", builtIn))).toBe(
		"Table Grid is a built-in style and cannot be deleted.",
	);
});

test("press.new-table-style.default", async () => {
	const values = random("press.new-table-style.default");
	const { tool } = await reportInCell(values);
	const style = `Grid Table 4 - Accent ${values.int(1, 6)}`;
	await placeAtEnd(tool, 11);
	await tool.run("table.default-style", { style });
	await tool.run("table.insert", { columns: 2, rows: 2 });
	expect(tableCount(tool)).toBe(2);
	expect(tableAt(tool, 2).style).toBe(style);
	expect(tableAt(tool, 1).style).toBe("Table Grid");
	const kinds = tool.state().body.map((block) => block.kind);
	expect(kinds.slice(10, 13)).toEqual(["table", "paragraph", "table"]);
});

test("press.new-table-style.settings", async () => {
	const { tool } = await reportInCell(random("press.new-table-style.settings"));
	await expectSettings(tool, "press.new-table-style");
	expect(await dialogSettings(tool, "table.new-style")).toMatchObject({
		name: "Style1",
		basedOn: "Table Normal",
		newDocuments: false,
	});
});
