import { expect, test } from "vitest";
import {
	dialogSettings,
	expectSettings,
	makeChapters,
	openFile,
	openFixture,
	type Press,
	paragraphAt,
	place,
	placeAtEnd,
	random,
	runsBetween,
	saveDocx,
	select,
	textAt,
	word,
	writeDocx,
} from "./support.ts";
import { codesOf, enabling } from "./support-references.ts";

const refer = (tool: Press, args: Readonly<Record<string, unknown>>) =>
	tool.run("insert.cross-reference", args);
const type = (tool: Press, text: string) => tool.run("text.type", { text });

test("press.cross-references.heading", async () => {
	const values = random("press.cross-references.heading");
	const book = makeChapters(values, values.int(4, 6));
	const page = values.int(2, book.count);
	const heading = book.paragraph(4 * page - 3);
	const tool = await openFile(book.file);
	await placeAtEnd(tool, 3);
	await type(tool, " ");
	await refer(tool, { type: "Heading", item: heading.text, to: "Heading text" });
	await type(tool, " ");
	await refer(tool, { type: "Heading", item: heading.text, to: "Page number" });
	expect(textAt(tool, 3)).toBe(`${book.paragraph(3).text} ${heading.text} ${page}`);
	const saved = await saveDocx(tool);
	const [text = "", number = ""] = codesOf(saved);
	const mark = text.match(/^REF (_Ref\d{9}) \\h$/)?.[1];
	expect(mark, `the code ${text}`).toBeDefined();
	expect(number).toBe(`PAGEREF ${mark} \\h`);
	const marked = saved.bookmarks.find((bookmark) => bookmark.name === mark);
	expect(marked?.paragraph).toBe(heading.number);
	expect(marked?.text.trim()).toBe(heading.text);
});

test("press.cross-references.position", async () => {
	const values = random("press.cross-references.position");
	const book = makeChapters(values, values.int(5, 7));
	const home = values.int(2, book.count - 2);
	const [before, after] = [values.int(1, home - 1), values.int(home + 1, book.count - 1)];
	const title = (chapter: number) => book.paragraph(4 * chapter - 3).text;
	const from = book.paragraph(4 * home - 1);
	const tool = await openFile(book.file);
	await placeAtEnd(tool, from.number);
	await type(tool, " See ");
	await refer(tool, { type: "Heading", item: title(after), to: "Above/below" });
	await type(tool, " ");
	await refer(tool, { type: "Heading", item: title(before), to: "Above/below" });
	await type(tool, " ");
	const last = { type: "Heading", item: title(book.count), to: "Page number" };
	await refer(tool, { ...last, includePosition: true });
	expect(textAt(tool, from.number)).toBe(`${from.text} See below above on page ${book.count}`);
	const codes = codesOf(tool);
	expect(codes).toHaveLength(3);
	for (const [index, name] of ["REF", "REF", "PAGEREF"].entries()) {
		expect(codes[index]).toMatch(new RegExp(`^${name} _Ref\\d{9} (.* )?\\\\p( |$)`));
	}
});

test("press.cross-references.number", async () => {
	const values = random("press.cross-references.number");
	const items: string[] = [];
	const count = values.int(3, 6);
	while (items.length < count) items.push(word(values, items));
	const chosen = values.int(2, count);
	const blocks = [...items.map((text) => ({ text, list: "numbers" })), ""];
	const tool = await openFile({ name: "numbered.docx", bytes: writeDocx({ blocks }) });
	await place(tool, count + 1);
	await refer(tool, { item: chosen });
	await type(tool, " ");
	await refer(tool, { type: "Numbered item", item: chosen, to: "Paragraph text" });
	expect(textAt(tool, count + 1)).toBe(`${chosen} ${items[chosen - 1]}`);
	const codes = codesOf(tool);
	expect(codes).toHaveLength(2);
	expect(codes[0]).toMatch(/^REF _Ref\d{9} \\r \\h$/);
	expect(codes[1]).toMatch(/^REF _Ref\d{9} \\h$/);
});

test("press.cross-references.note", async () => {
	const values = random("press.cross-references.note");
	const words = Array.from({ length: values.int(2, 5) }, () => word(values));
	const chosen = values.int(1, words.length);
	const text = words.flatMap((each, index) => [
		`${index === 0 ? "" : " "}${each}`,
		{ footnote: `Seen in ${each}` },
	]);
	const tool = await openFile({
		name: "notes.docx",
		bytes: writeDocx({ blocks: [{ text: [...text, "."] }] }),
	});
	const before = textAt(tool, 1);
	await placeAtEnd(tool, 1);
	await type(tool, " ");
	await refer(tool, { type: "Footnote", item: chosen, to: "Footnote number", link: false });
	expect(textAt(tool, 1)).toBe(`${before} ${chosen}`);
	expect(codesOf(tool)).toHaveLength(1);
	expect(codesOf(tool)[0]).toMatch(/^NOTEREF _Ref\d{9}$/);
	await place(tool, 1, before.length + 2);
	expect(tool.state().disabled).toContain("edit.open-link");
	const saved = paragraphAt(await saveDocx(tool), 1);
	const [number] = runsBetween(saved, before.length + 1, before.length + 2);
	expect(number?.properties["w:vertAlign"]?.attributes["w:val"] ?? "baseline").toBe("baseline");
});

test("press.cross-references.update", async () => {
	const values = random("press.cross-references.update");
	const book = makeChapters(values, values.int(4, 6));
	const heading = book.paragraph(4 * values.int(2, book.count) - 3);
	const [first, second] = heading.words;
	const typed = word(values);
	const result = () => tool.state().fields[0]?.result;
	const tool = await openFile(book.file);
	await placeAtEnd(tool, 3);
	await refer(tool, { type: "Heading", item: heading.text, to: "Heading text" });
	await place(tool, heading.number, second?.start);
	await type(tool, `${typed} `);
	expect(result()).toBe(heading.text);
	await tool.run("select.all");
	await tool.run("field.update");
	expect(textAt(tool, heading.number)).toBe(`${first?.text} ${typed} ${second?.text}`);
	expect(result()).toBe(`${first?.text} ${typed} ${second?.text}`);
	const end = textAt(tool, heading.number).length;
	await select(tool, { paragraph: heading.number, start: 0, end });
	await tool.run("text.delete");
	await tool.run("select.all");
	await tool.run("field.update");
	expect(result()).toBe("Error! Reference source not found.");
});

test("press.cross-references.settings", async () => {
	const tool = await openFixture("long.docx");
	await placeAtEnd(tool, 3);
	const separateNumbers = { type: "Numbered item", to: "Paragraph number (full context)" };
	await expectSettings(enabling(tool, { separateNumbers }), "press.cross-references");
	expect(await dialogSettings(tool, "insert.cross-reference")).toMatchObject({
		type: "Numbered item",
		link: true,
		includePosition: false,
	});
});
