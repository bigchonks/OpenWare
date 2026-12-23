import { expect, test } from "vitest";
import {
	dialogSettings,
	expectSettings,
	openFile,
	type Press,
	random,
	saveDocx,
	select,
	selectText,
	tableAt,
	tableCount,
	textAt,
	textsIn,
	word,
	writeDocx,
} from "./support.ts";
import {
	cell,
	expectRepeated,
	exportedPages,
	makeLongTable,
	placeInCell,
	prepared,
	reportInCell,
	rowSwitch,
	textsOf,
} from "./support-tables.ts";

test("press.table-data.from-text", async () => {
	const values = random("press.table-data.from-text");
	const columns = values.int(3, 5);
	const made: string[] = [];
	const row = (count: number) =>
		Array.from({ length: count }, () => {
			made.push(word(values, made));
			return made.at(-1) ?? "";
		});
	const [first, second] = [row(columns - 1), row(columns)];
	const blocks = [first.join(","), second.join(",")];
	const name = `${word(values, made).toLowerCase()}.docx`;
	const tool = await openFile({ name, bytes: writeDocx({ blocks }) });
	await select(tool, { paragraph: 1, start: 0, to: 2, end: blocks[1]?.length ?? 0 });
	expect(await dialogSettings(tool, "table.from-text")).toMatchObject({
		separator: "commas",
		columns,
	});
	await tool.run("table.from-text");
	expect(tableAt(tool, 1).style).toBe("Table Grid");
	expect(textsOf(tool)).toEqual([[...first, ""], second]);
	await tool.run("edit.undo");
	expect(tableCount(tool)).toBe(0);
	expect(textsIn(tool)).toEqual(blocks);
});

test("press.table-data.to-text", async () => {
	const values = random("press.table-data.to-text");
	const { tool, report } = await reportInCell(values, values.int(1, 3), values.int(1, 3));
	const texts = report.paragraphs.map((paragraph) => paragraph.text);
	const [before, after] = [texts.slice(0, 10), texts.slice(10)];
	await tool.run("table.to-text");
	expect(tableCount(tool)).toBe(0);
	expect(textsIn(tool)).toEqual([
		...before,
		...report.table.map((row) => row.join("\t")),
		...after,
	]);
	const other = await openFile(report.file);
	await placeInCell(other, 1, 1);
	await other.run("table.to-text", { separator: "paragraphs" });
	expect(tableCount(other)).toBe(0);
	expect(textsIn(other)).toEqual([...before, ...report.table.flat(), ...after]);
});

test("press.table-data.repeat-header", async () => {
	const values = random("press.table-data.repeat-header");
	const long = makeLongTable(values, 1);
	const tool = await openFile(long.file);
	await placeInCell(tool, values.int(2, 9), 1);
	expect(tool.state().disabled).toContain("table.repeat-header-rows");
	await placeInCell(tool, 1, 1);
	expect(tool.state().disabled).not.toContain("table.repeat-header-rows");
	await tool.run("table.repeat-header-rows");
	expectRepeated(await exportedPages(tool), long.head);
	expect(rowSwitch(tableAt(await saveDocx(tool), 1), 1, "w:tblHeader")).toBe(true);
});

/** Adds a fourth row to Table 1, as Tab in its last cell does. */
async function addRow(tool: Press): Promise<void> {
	await placeInCell(tool, 3, 3);
	await tool.run("table.next-cell");
}

test("press.table-data.formula", async () => {
	const values = random("press.table-data.formula");
	const { tool, report } = await reportInCell(values);
	const [old = "", kept = ""] = [report.table[1]?.[1], report.table[2]?.[1]];
	const changed = String(Number(old) + values.int(1, 50));
	const result = String(Number(old) + Number(kept));
	const place = cell(4, 2);
	await addRow(tool);
	await placeInCell(tool, 4, 2);
	expect(await dialogSettings(tool, "table.formula")).toMatchObject({ formula: "=SUM(ABOVE)" });
	await tool.run("table.formula", { formula: "=SUM(ABOVE)" });
	expect(textAt(tool, 1, place)).toBe(result);
	const { fields } = await saveDocx(tool);
	expect(fields.map((field) => field.code.replace(/\s+/g, ""))).toEqual(["=SUM(ABOVE)"]);
	expect(fields[0]).toMatchObject({ in: place, result });
	await selectText(tool, 1, old, cell(2, 2));
	await tool.run("text.type", { text: changed });
	expect(textAt(tool, 1, place)).toBe(result);
	await selectText(tool, 1, result, place);
	await tool.run("field.update");
	expect(textAt(tool, 1, place)).toBe(String(Number(changed) + Number(kept)));
});

test("press.table-data.functions", async () => {
	const values = random("press.table-data.functions");
	const { tool, report } = await reportInCell(values);
	const [b2, c2, b3, c3] = [report.table[1], report.table[2]].flatMap((row) =>
		(row ?? []).slice(1).map(Number),
	) as [number, number, number, number];
	const limit = values.int(10, 99);
	const formulas: [Record<string, string>, string][] = [
		[{ formula: "=AVERAGE(B2:C3)*2", numberFormat: "0.00" }, ((b2 + c2 + b3 + c3) / 2).toFixed(2)],
		[{ formula: `=IF(B2>${limit},B3,0)` }, b2 > limit ? String(b3) : "0"],
		[{ formula: "=SUM(B2" }, "!Syntax Error"],
	];
	await addRow(tool);
	const results: unknown[] = [];
	for (const [index, [args]] of formulas.entries()) {
		await placeInCell(tool, 4, index + 1);
		results.push(await tool.run("table.formula", args));
	}
	const expected = formulas.map(([, result]) => result);
	expect(results).toEqual(expected);
	expect(textsOf(tool)[3]).toEqual(expected);
});

test("press.table-data.settings", async () => {
	const values = random("press.table-data.settings");
	const { tool, report } = await reportInCell(values);
	const { text } = report.word(3, values.int(1, 9));
	const asked = prepared(tool, async (command) => {
		if (command === "table.from-text") await selectText(tool, 3, text);
		else await placeInCell(tool, 1, 1);
	});
	await expectSettings(asked, "press.table-data");
	expect(await dialogSettings(asked, "table.to-text")).toMatchObject({ separator: "tabs" });
	expect(await dialogSettings(asked, "table.from-text")).toMatchObject({
		separator: "paragraphs",
		columns: 1,
	});
});
