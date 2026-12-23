import { expect, test } from "vitest";
import {
	type Docx,
	makeLine,
	openFile,
	type Press,
	place,
	placeAtEnd,
	random,
	saveDocx,
	textAt,
} from "./support.ts";
import { labelsOf, openNumbered } from "./support-paragraph.ts";

const INSERT = "field.list-number";

/** The instructions of the ListNum fields of a saved file, in the order of the text. */
const listNumbers = (docx: Docx) =>
	docx.fields.map((field) => field.code).filter((code) => /^LISTNUM\b/i.test(code));

test("press.list-fields.insert", async () => {
	const values = random("press.list-fields.insert");
	const line = makeLine(values);
	const { text } = line.paragraph(1);
	const [one, other] = [line.word(1, values.int(2, 3)).start, line.word(1, values.int(4, 6)).start];
	const tool = await openFile(line.file);
	await place(tool, 1, one);
	await tool.run(INSERT);
	await place(tool, 1, other + 2);
	await tool.run(INSERT);
	const numbered = `${text.slice(0, one)}1)${text.slice(one, other)}2)${text.slice(other)}`;
	expect(textAt(tool, 1)).toBe(numbered);
	expect(listNumbers(await saveDocx(tool))).toHaveLength(2);
});

test("press.list-fields.level", async () => {
	const line = makeLine(random("press.list-fields.level"));
	const { text } = line.paragraph(1);
	const tool: Press = await openFile(line.file);
	for (const offset of [0, 2]) {
		await place(tool, 1, offset);
		await tool.run(INSERT);
	}
	expect(textAt(tool, 1)).toBe(`1)2)${text}`);
	await place(tool, 1, 4);
	await tool.run("field.list-number-level", { change: "in" });
	expect(textAt(tool, 1)).toBe(`1)a)${text}`);
	const codes = listNumbers(await saveDocx(tool));
	expect(codes).toHaveLength(2);
	expect(codes[1]).toMatch(/\\l\s*"?2\b/);
	await place(tool, 1, 4);
	await tool.run("field.list-number-level", { change: "out" });
	expect(textAt(tool, 1)).toBe(`1)2)${text}`);
});

test("press.list-fields.numbered", async () => {
	const { tool, report } = await openNumbered(random("press.list-fields.numbered"));
	const [north, south] = [7, 8].map((number) => report.paragraph(number).text);
	await placeAtEnd(tool, 8);
	await tool.run(INSERT);
	expect(textAt(tool, 8)).toBe(`${south}a)`);
	expect(labelsOf(tool, 7, 8, 9)).toEqual(["1.", "2.", "3."]);
	await placeAtEnd(tool, 7);
	await tool.run(INSERT, { list: "LegalDefault", level: 1 });
	expect(textAt(tool, 7)).toBe(`${north}1.`);
	expect(textAt(tool, 8)).toBe(`${south}a)`);
});
