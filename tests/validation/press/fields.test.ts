import { expect, test } from "vitest";
import {
	dialogSettings,
	expectSelected,
	expectSettings,
	makeChapters,
	makeLine,
	openFile,
	place,
	placeAtEnd,
	problemAfter,
	random,
	saveDocx,
	select,
	textAt,
	textsIn,
	word,
	writeDocx,
} from "./support.ts";
import { codesOf, numberText, plainCode } from "./support-references.ts";

const ORDINALS = [
	...["first", "second", "third", "fourth", "fifth"],
	...["sixth", "seventh", "eighth", "ninth", "tenth"],
];

test("press.fields.insert", async () => {
	const values = random("press.fields.insert");
	const line = makeLine(values);
	const [author, title] = [word(values), word(values)];
	const bytes = writeDocx({ ...line.spec, author, title });
	const tool = await openFile({ name: line.file.name, bytes });
	await placeAtEnd(tool, 1);
	await tool.run("insert.field", { code: "AUTHOR \\* Upper" });
	await tool.run("text.type", { text: " " });
	await tool.run("insert.field", { code: "TITLE", preserveFormatting: false });
	const codes = ["AUTHOR \\* Upper \\* MERGEFORMAT", "TITLE"];
	expect(textsIn(tool)).toEqual([`${line.paragraph(1).text}${author.toUpperCase()} ${title}`]);
	expect(codesOf(tool)).toEqual(codes);
	const { fields } = await saveDocx(tool);
	expect(fields.map((field) => ({ ...field, code: plainCode(field.code) }))).toMatchObject([
		{ code: codes[0], result: author.toUpperCase(), simple: false },
		{ code: codes[1], result: title, simple: false },
	]);
});

test("press.fields.formula", async () => {
	const values = random("press.fields.formula");
	const book = makeChapters(values, values.int(4, 6));
	const page = values.int(2, book.count);
	const from = book.paragraph(4 * page - 1);
	const [half, roman, ordinal] = [2 * values.int(2, 9) + 1, values.int(11, 39), values.int(1, 10)];
	const [more, limit] = [values.int(1, 9), values.pick([page - 1, page])];
	const [yes, no] = [word(values).toLowerCase(), word(values).toLowerCase()];
	const cases = [
		[`= ${half} / 2 \\# "0.00"`, (half / 2).toFixed(2)],
		[`= ${roman} \\* ROMAN`, numberText(roman, "upperRoman")],
		[`= ${ordinal} \\* OrdText`, ORDINALS[ordinal - 1]],
		[`= {PAGE} + ${more}`, String(page + more)],
		[`IF {PAGE} > ${limit} "${yes}" "${no}"`, page > limit ? yes : no],
	];
	const tool = await openFile(book.file);
	await placeAtEnd(tool, from.number);
	for (const [code] of cases) {
		await tool.run("text.type", { text: " " });
		await tool.run("insert.field", { code });
	}
	expect(textAt(tool, from.number)).toBe([from.text, ...cases.map(([, shown]) => shown)].join(" "));
});

test("press.fields.update", async () => {
	const values = random("press.fields.update");
	const [name, marked, rest] = [word(values), word(values), word(values).toLowerCase()];
	const typed = word(values).toLowerCase().slice(0, values.int(2, 5));
	const text = [
		{ text: marked, bookmark: name },
		` ${rest}. `,
		{ field: `REF ${name}`, result: marked },
	];
	const tool = await openFile({ name: "marked.docx", bytes: writeDocx({ blocks: [{ text }] }) });
	const result = () => tool.state().fields.map((field) => field.result);
	const updateAll = async () => {
		await tool.run("select.all");
		await tool.run("field.update");
	};
	await place(tool, 1, 1);
	await tool.run("text.type", { text: typed });
	expect(result()).toEqual([marked]);
	await tool.run("select.all");
	await tool.run("field.lock");
	expect(tool.state().fields[0]?.locked).toBe(true);
	await updateAll();
	expect(result()).toEqual([marked]);
	await tool.run("field.unlock");
	await updateAll();
	const now = `${marked[0]}${typed}${marked.slice(1)}`;
	expect(result()).toEqual([now]);
	await select(tool, { paragraph: 1, start: 0, end: now.length });
	await tool.run("text.delete");
	await updateAll();
	expect(result()).toEqual(["Error! Reference source not found."]);
});

test("press.fields.braces", async () => {
	const values = random("press.fields.braces");
	const [one, other] = [values.int(3, 9), values.int(3, 9)];
	const code = `= ${one} * ${other}`;
	const result = String(one * other);
	const tool = await openFile({ name: "sum.docx", bytes: writeDocx({ blocks: [code] }) });
	const fields = () =>
		tool.state().fields.map((field) => [plainCode(field.code), field.result, field.showsCode]);
	await tool.run("select.all");
	await tool.run("insert.field-braces");
	expect(fields()).toEqual([[code, "", true]]);
	await tool.run("field.update");
	expect(fields()).toEqual([[code, result, false]]);
	expect(textsIn(tool)).toEqual([result]);
	await tool.run("select.all");
	await tool.run("field.toggle-code");
	expect(fields()).toEqual([[code, result, true]]);
	await tool.run("field.unlink");
	expect(fields()).toEqual([]);
	expect(textsIn(tool)).toEqual([result]);
});

test("press.fields.move", async () => {
	const values = random("press.fields.move");
	const [a, b, c] = [word(values), word(values).toLowerCase(), word(values).toLowerCase()];
	const [one, two, three] = [values.int(1, 9), values.int(10, 99), values.int(100, 999)];
	const field = (value: number) => ({ field: `= ${value}`, result: String(value) });
	const text = [a, field(one), b, field(two), c];
	const tool = await openFile({ name: "fields.docx", bytes: writeDocx({ blocks: [{ text }] }) });
	const first = { paragraph: 1, start: a.length, end: a.length + 1 };
	const start = first.end + b.length;
	const second = { paragraph: 1, start, end: start + 2 };
	await place(tool, 1);
	for (const expected of [first, second, second]) {
		await tool.run("field.next");
		expectSelected(tool, expected);
	}
	await tool.run("field.previous");
	expectSelected(tool, first);
	await tool.run("field.edit", { code: `= ${three}` });
	const problem = await problemAfter(tool, () => tool.run("insert.field", { code: "NONSENSE" }));
	expect(problem).toBe("There is no field named NONSENSE.");
	expect(textsIn(tool)).toEqual([`${a}${three}${b}${two}${c}`]);
	expect(tool.state().fields).toHaveLength(2);
});

test("press.fields.settings", async () => {
	const text = [{ field: "= 1", result: "1" }];
	const tool = await openFile({ name: "field.docx", bytes: writeDocx({ blocks: [{ text }] }) });
	await place(tool, 1, 1);
	await expectSettings(tool, "press.fields");
	expect(await dialogSettings(tool, "insert.field")).toMatchObject({ preserveFormatting: true });
	expect(await dialogSettings(tool, "field.update")).toMatchObject({
		tables: "Update page numbers only",
	});
});
