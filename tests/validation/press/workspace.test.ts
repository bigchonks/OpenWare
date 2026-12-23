import { expect, test } from "vitest";
import {
	expectCursor,
	expectNear,
	firstOnPage,
	HARBOR,
	makeChapters,
	makeDocument,
	makeLine,
	newDocument,
	openFile,
	openFixture,
	paragraphAt,
	place,
	problemAfter,
	random,
	stylesIn,
	TOLERANCE,
	tableAt,
	tableCount,
	tableTexts,
	textAt,
	textsIn,
	word,
	writeDocx,
} from "./support.ts";

test("press.workspace.new", async () => {
	const tool = await openFixture("report.docx");
	await tool.run("file.new");
	const { document, pages, status } = tool.state();
	expect(textsIn(tool)).toEqual([""]);
	expect(stylesIn(tool)).toEqual(["Normal"]);
	expect(tableCount(tool)).toBe(0);
	expectCursor(tool, 1, 0);
	expect(document.name).toBe("Document1");
	expect(document.theme.name).toBe("Openware");
	expect(pages).toHaveLength(1);
	expect(document.sections).toHaveLength(1);
	expectNear(pages[0]?.width, 595.3, TOLERANCE.length, "the page's width");
	expectNear(pages[0]?.height, 841.9, TOLERANCE.length, "the page's height");
	for (const side of ["top", "bottom", "left", "right"] as const) {
		expectNear(document.sections[0]?.margins[side], 72, TOLERANCE.length, `the ${side} margin`);
	}
	expect(status).toBe("Page 1 of 1");
});

test("press.workspace.open", async () => {
	const report = makeDocument(random("press.workspace.open"));
	const tool = await newDocument();
	await tool.open([report.file]);
	expect(tool.state().document.name).toBe(report.file.name);
	expect(textsIn(tool)).toEqual(report.paragraphs.map((paragraph) => paragraph.text));
	expect(stylesIn(tool)).toEqual(report.paragraphs.map((paragraph) => paragraph.style));
	expect(tableCount(tool)).toBe(1);
	expect(tableTexts(tableAt(tool, 1))).toEqual(report.table);
	for (const number of report.list) {
		expect(paragraphAt(tool, number).list).toMatchObject({ label: "•", level: 1 });
	}
	expect(paragraphAt(tool, 10).list).toBeNull();
	expectCursor(tool, 1, 0);
});

test("press.workspace.pages", async () => {
	const values = random("press.workspace.pages");
	const book = makeChapters(values, values.int(4, 7));
	const page = values.int(2, book.count);
	const heading = 4 * page - 3;
	const tool = await newDocument();
	await tool.open([book.file]);
	expect(tool.state().pages).toHaveLength(book.count);
	expect(tool.state().status).toBe(`Page 1 of ${book.count}`);
	expect(firstOnPage(tool, page)).toBe(heading);
	expect(tool.state().pages[page - 1]?.text.split("\n")[0]).toBe(book.paragraph(heading).text);
	expect(paragraphAt(tool, heading).style).toBe("Heading 1");
	await place(tool, heading);
	expect(tool.state().status).toBe(`Page ${page} of ${book.count}`);
});

test("press.workspace.template", async () => {
	const values = random("press.workspace.template");
	const first = `${word(values)},`;
	const blocks = [first, `${word(values, [first])} ${word(values, [first]).toLowerCase()},`];
	const name = `${word(values).toLowerCase()}.dotx`;
	const tool = await newDocument();
	await tool.open([{ name, bytes: writeDocx({ kind: "dotx", theme: HARBOR, blocks }) }]);
	expect(tool.state().document.name).toBe(name);
	expect(tool.state().document.theme.name).toBe("Harbor");
	expect(textsIn(tool)).toEqual(blocks);
	expect(stylesIn(tool)).toEqual(["Normal", "Normal"]);
});

test("press.workspace.invalid", async () => {
	const values = random("press.workspace.invalid");
	const report = makeDocument(values);
	const broken = {
		name: `${word(values).toLowerCase()}.docx`,
		bytes: new TextEncoder().encode(`${word(values)} ${word(values)}, not a document.\n`),
	};
	const tool = await openFile(report.file);
	expect(await problemAfter(tool, () => tool.open([broken]))).toBe(
		`Press cannot open ${broken.name}. It is not a document or is damaged.`,
	);
	expect(tool.state().document.name).toBe(report.file.name);
	expect(textsIn(tool)).toEqual(report.paragraphs.map((paragraph) => paragraph.text));
});

test("press.workspace.ask", async () => {
	const line = makeLine(random("press.workspace.ask"));
	const changed = `New ${line.paragraph(1).text}`;
	const tool = await openFile(line.file);
	await place(tool, 1);
	await tool.run("text.type", { text: "New " });
	await expect(tool.run("file.new")).rejects.toThrow(
		`Do you want to save the changes you made to ${line.file.name}?`,
	);
	expect(textsIn(tool)).toEqual([changed]);
	await tool.run("file.new", { unsaved: "cancel" }).catch(() => undefined);
	expect(textAt(tool, 1)).toBe(changed);
	expect(tool.state().document.name).toBe(line.file.name);
	await tool.run("file.new", { unsaved: "discard" });
	expect(textsIn(tool)).toEqual([""]);
	expect(tool.state().document.name).toBe("Document1");
});
