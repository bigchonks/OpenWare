import { expect, test } from "vitest";
import {
	makeLine,
	newDocument,
	openFile,
	placeAtEnd,
	random,
	saveDocx,
	selectText,
	tableAt,
	tableTexts,
	textsIn,
} from "./support.ts";
import { cell, savedCell, textsOf } from "./support-tables.ts";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

test("press.quick-tables.calendar", async () => {
	const tool = await newDocument();
	await tool.run("table.quick-table", { name: "Month Calendar" });
	expect(tableAt(tool, 1).style).toBe("Grid Table 4 - Accent 1");
	const weeks = Array.from({ length: 5 }, (_, week) =>
		DAYS.map((_day, index) => {
			const date = 7 * week + index + 1;
			return date > 31 ? "" : String(date);
		}),
	);
	expect(textsOf(tool)).toEqual([["January"], DAYS, ...weeks]);
});

test("press.quick-tables.invoice", async () => {
	const values = random("press.quick-tables.invoice");
	const amount = (values.int(100, 99_999) / 100).toFixed(2);
	const tool = await newDocument();
	await tool.run("table.quick-table", { name: "Invoice Lines" });
	await selectText(tool, 1, "0.00", cell(2, 4));
	await tool.run("text.type", { text: amount });
	expect(textsOf(tool)[1]?.[3]).toBe(amount);
	await tool.run("table.select", { what: "table" });
	await tool.run("field.update");
	expect(textsOf(tool)[4]).toEqual(["Total", amount]);
	const docx = await saveDocx(tool);
	expect(savedCell(docx, cell(5, 1)).span).toBe(3);
	const field = docx.fields.find((each) => JSON.stringify(each.in) === JSON.stringify(cell(5, 2)));
	expect(field?.code.replace(/\s+/g, "")).toMatch(/^=SUM\(ABOVE\)/);
	expect(field?.result).toBe(amount);
});

test("press.quick-tables.saved", async () => {
	const line = makeLine(random("press.quick-tables.saved"));
	const tool = await openFile(line.file);
	await placeAtEnd(tool, 1);
	await tool.run("table.quick-table", { name: "Matrix" });
	const docx = await saveDocx(tool);
	expect(docx.body.map((block) => block.kind)).toEqual(["paragraph", "table", "paragraph"]);
	expect(textsIn(docx)).toEqual([line.paragraph(1).text, ""]);
	const table = tableAt(docx, 1);
	expect(table.styleId).toBe("GridTable5Dark-Accent1");
	const texts = tableTexts(table);
	expect(texts.map((row) => row.length)).toEqual([5, 5, 5, 5, 5]);
	expect(texts.slice(0, 2)).toEqual([
		["Distance", "A", "B", "C", "D"],
		["A", "0", "10", "20", "30"],
	]);
});
