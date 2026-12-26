import { expect, test } from "vitest";
import {
	descendants,
	dialogSettings,
	find,
	makeDocument,
	makeLine,
	newDocument,
	numberAt,
	openFile,
	paragraphAt,
	problemAfter,
	random,
	readDocx,
	saveDocx,
	stylesIn,
	tableAt,
	tableTexts,
	textAt,
	textsIn,
	word,
} from "./support.ts";
import { madeWords, makeExtra, stem, typeAtStart } from "./support-files.ts";

const MAIN = "application/vnd.openxmlformats-officedocument.wordprocessingml";

test("press.save.round-trip", async () => {
	const values = random("press.save.round-trip");
	const report = makeDocument(values);
	const typed = word(values);
	const texts = report.paragraphs.map(({ number, text }) =>
		number === 10 ? `${typed} ${text}` : text,
	);
	const tool = await openFile(report.file);
	await typeAtStart(tool, 10, `${typed} `);
	const saved = await tool.save();
	expect(saved.name).toBe(report.file.name);
	await tool.run("file.new");
	await tool.open([saved]);
	expect(textsIn(tool)).toEqual(texts);
	expect(stylesIn(tool)).toEqual(report.paragraphs.map((paragraph) => paragraph.style));
	for (const number of report.list) {
		expect(paragraphAt(tool, number).list).toMatchObject({ label: "•", level: 1 });
	}
	const docx = readDocx(saved);
	const lists = report.list.map((number) => paragraphAt(docx, number).list?.numId);
	expect(new Set(lists).size, "the lists the bullets are in").toBe(1);
	expect(tableAt(tool, 1).style).toBe("Table Grid");
	expect(tableTexts(tableAt(tool, 1))).toEqual(report.table);
});

test("press.save.ooxml", async () => {
	const typed = word(random("press.save.ooxml"));
	const tool = await newDocument();
	await tool.run("text.type", { text: typed });
	const docx = await saveDocx(tool);
	expect(docx.main).toBe("word/document.xml");
	expect(descendants(docx.document, "w:p")).toHaveLength(1);
	expect(textsIn(docx)).toEqual([typed]);
	const page = find(docx.document, "w:body/w:sectPr/w:pgSz");
	expect([numberAt(page, "w:w"), numberAt(page, "w:h")]).toEqual([11906, 16838]);
	const margins = find(docx.document, "w:body/w:sectPr/w:pgMar");
	for (const side of ["top", "bottom", "left", "right"]) {
		expect(numberAt(margins, `w:${side}`), `the ${side} margin`).toBe(1440);
	}
	const normal = descendants(docx.xml("word/styles.xml"), "w:style").find(
		(style) => style.attributes["w:styleId"] === "Normal",
	);
	expect(normal?.attributes["w:type"]).toBe("paragraph");
});

test("press.save.saved", async () => {
	const values = random("press.save.saved");
	const line = makeLine(values);
	const typed = word(values);
	const tool = await openFile(line.file);
	await typeAtStart(tool, 1, `${typed} `);
	const saved = await tool.save();
	expect(saved.name).toBe(line.file.name);
	expect(textsIn(readDocx(saved))).toEqual([`${typed} ${line.paragraph(1).text}`]);
	await tool.run("file.new");
	expect(textsIn(tool)).toEqual([""]);
});

test("press.save.types", async () => {
	const values = random("press.save.types");
	const report = makeDocument(values);
	const texts = report.paragraphs.map((paragraph) => paragraph.text);
	const name = word(values).toLowerCase();
	const tool = await openFile(report.file);
	const template = await tool.save({ format: "dotx" });
	expect(template.name).toBe(`${stem(report.file)}.dotx`);
	expect(readDocx(template).mainType).toBe(`${MAIN}.template.main+xml`);
	expect(textsIn(readDocx(template))).toEqual(texts);
	const document = await tool.save({ format: "docx", name });
	expect(document.name).toBe(`${name}.docx`);
	expect(readDocx(document).mainType).toBe(`${MAIN}.document.main+xml`);
	expect(textsIn(readDocx(document))).toEqual(texts);
	expect(tool.state().document.name).toBe(`${name}.docx`);
	const again = await (await openFile(template)).save();
	expect(again.name).toBe(template.name);
	expect(readDocx(again).mainType).toBe(`${MAIN}.template.main+xml`);
});

test("press.save.name", async () => {
	const values = random("press.save.name");
	const [first = "", second = "", other = ""] = madeWords(values, 3);
	const typed = `${first} ${second.toLowerCase()}`;
	const refused = `${other}${values.pick([...'\\/:*?"<>|'])}b`;
	const tool = await newDocument();
	await tool.run("text.type", { text: typed });
	expect(await dialogSettings(tool, "save")).toMatchObject({ name: typed, format: "docx" });
	const problem = 'A file name cannot contain \\ / : * ? " < > or |.';
	expect(await problemAfter(tool, () => tool.save({ name: refused }))).toBe(problem);
	expect(tool.state().document.name).toBe("Document1");
	const saved = await tool.save({ name: typed });
	expect(saved.name).toBe(`${typed}.docx`);
	expect(textsIn(readDocx(saved))).toEqual([typed]);
});

test("press.save.unknown-parts", async () => {
	const values = random("press.save.unknown-parts");
	const extra = makeExtra(values);
	const typed = word(values);
	const tool = await openFile(extra.file);
	await typeAtStart(tool, 1, `${typed} `);
	const docx = await saveDocx(tool);
	expect(textAt(docx, 1)).toBe(`${typed} ${extra.text}`);
	expect(docx.text("customXml/item1.xml")).toContain(extra.customXml);
	expect(textsIn(docx, { header: "primary", section: 1 })).toEqual([extra.header]);
	expect(docx.bookmarks.map((bookmark) => bookmark.name)).toContain(extra.bookmark);
});
