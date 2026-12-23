import { expect, test } from "vitest";
import {
	descendants,
	expectCursor,
	makeLine,
	makeShapes,
	openFile,
	paragraphAt,
	place,
	placeAtEnd,
	random,
	saveDocx,
	select,
	selectText,
	stylesIn,
	textsIn,
} from "./support.ts";
import {
	expectDisabled,
	expectMargins,
	expectSize,
	makeSections,
	pageAt,
	savedSection,
	sectionAt,
} from "./support-pages.ts";

/** The number of the page each body paragraph starts on. */
const pagesOf = (tool: Awaited<ReturnType<typeof openFile>>) =>
	textsIn(tool).map((_, index) => paragraphAt(tool, index + 1).page);

test("press.breaks.page", async () => {
	const values = random("press.breaks.page");
	const line = makeLine(values);
	const { text } = line.paragraph(1);
	const at = line.word(1, values.int(2, 5)).start + 2;
	const tool = await openFile(line.file);
	await place(tool, 1, at);
	await tool.run("insert.page-break");
	expect(textsIn(tool)).toEqual([`${text.slice(0, at)}\f`, text.slice(at)]);
	expect(stylesIn(tool)).toEqual(["Normal", "Normal"]);
	expect(tool.state().pages).toHaveLength(2);
	expect(pagesOf(tool)).toEqual([1, 2]);
	expectCursor(tool, 2, 0);
	const saved = await saveDocx(tool);
	const breaks = descendants(saved.document, "w:br").map((each) => each.attributes["w:type"]);
	expect(breaks).toEqual(["page"]);
	expect(saved.sections).toHaveLength(1);
});

test("press.breaks.column-line", async () => {
	const values = random("press.breaks.column-line");
	const line = makeLine(values);
	const { text } = line.paragraph(1);
	const first = values.int(2, 3);
	const [wrap, column] = [first, first + 2].map((position) => line.word(1, position).start);
	const [from, to] = [wrap ?? 0, column ?? 0];
	const tool = await openFile(line.file);
	await place(tool, 1, from);
	await tool.run("layout.text-wrapping-break");
	await place(tool, 1, to + 1);
	await tool.run("layout.column-break");
	expect(textsIn(tool)).toEqual([
		`${text.slice(0, from)}\v${text.slice(from, to)}\f`,
		text.slice(to),
	]);
	expect(pagesOf(tool)).toEqual([1, 2]);
	const saved = await saveDocx(tool);
	const [wrapping, ending, ...others] = descendants(saved.document, "w:br");
	expect(others).toEqual([]);
	expect(wrapping?.attributes).toMatchObject({ "w:type": "textWrapping", "w:clear": "all" });
	expect(ending?.attributes["w:type"]).toBe("column");
});

test("press.breaks.next-page", async () => {
	const values = random("press.breaks.next-page");
	const line = makeLine(values);
	const { text } = line.paragraph(1);
	const at = line.word(1, values.int(2, 5)).start + 2;
	const tool = await openFile(line.file);
	await place(tool, 1, at);
	await tool.run("layout.section-break", { kind: "next-page" });
	expect(textsIn(tool)).toEqual([text.slice(0, at), text.slice(at)]);
	expect(pagesOf(tool)).toEqual([1, 2]);
	expect(tool.state().document.sections).toHaveLength(2);
	for (const number of [1, 2]) {
		const section = sectionAt(tool, number);
		expect([section.first, section.last]).toEqual([number, number]);
		expectSize(section, 595.3, 841.9, `section ${number}`);
		expectMargins(section.margins, [72, 72, 72, 72], `section ${number}`);
	}
	const saved = await saveDocx(tool);
	expect(saved.sections.map((section) => section.type)).toEqual(["nextPage", "nextPage"]);
	expect(savedSection(saved, 1).last).toBe(1);
});

test("press.breaks.kinds", async () => {
	const values = random("press.breaks.kinds");
	const line = makeLine(values);
	const at = line.word(1, values.int(2, 5)).start;
	const tool = await openFile(line.file);
	for (const [kind, page, count] of [
		["continuous", 1, 1],
		["even-page", 2, 2],
		["odd-page", 3, 3],
	] as const) {
		await place(tool, 1, at);
		await tool.run("layout.section-break", { kind });
		expect(tool.state().document.sections, kind).toHaveLength(2);
		expect(paragraphAt(tool, 2).page, `the page of section 2, ${kind}`).toBe(page);
		expect(tool.state().pages, kind).toHaveLength(count);
		if (kind !== "odd-page") await tool.run("edit.undo");
	}
	expect(pageAt(tool, 2).text).toBe("");
	expect(savedSection(await saveDocx(tool), 2).type).toBe("oddPage");
});

test("press.breaks.delete", async () => {
	const values = random("press.breaks.delete");
	const second = values.int(2, 3);
	const breaks = [second, second + 2];
	const made = makeSections(values, breaks, [{}, {}, { start: "oddPage" }]);
	const [one = "", two = "", three = ""] = made.texts;
	const tool = await openFile(made.file);
	expect(tool.state().document.sections).toHaveLength(3);
	await placeAtEnd(tool, 2);
	await tool.run("text.delete");
	expect(textsIn(tool)).toEqual([one, two + three]);
	expect(tool.state().document.sections).toHaveLength(2);
	expect(paragraphAt(tool, 2).page).toBe(3);
	expect(pageAt(tool, 2).text).toBe("");
	await placeAtEnd(tool, 1);
	await tool.run("text.delete");
	expect(textsIn(tool)).toEqual([one + two + three]);
	expect(tool.state().document.sections).toHaveLength(1);
});

test("press.breaks.selection-disabled", async () => {
	const values = random("press.breaks.selection-disabled");
	const line = makeLine(values);
	const { text } = line.paragraph(1);
	const chosen = line.word(1, values.int(2, 5));
	const tool = await openFile(line.file);
	await select(tool, { paragraph: 1, start: chosen.start, end: chosen.end });
	await tool.run("layout.section-break", { kind: "next-page" });
	expect(textsIn(tool)).toEqual([text.slice(0, chosen.start), text.slice(chosen.start)]);
	expect(sectionAt(tool, 2).first).toBe(2);
	await tool.run("edit.undo");
	expect(textsIn(tool)).toEqual([text]);
	await selectText(tool, 1, chosen.text);
	await tool.run("insert.page-break");
	expect(textsIn(tool)).toEqual([`${text.slice(0, chosen.start)}\f`, text.slice(chosen.end)]);
	const drawing = await openFile(makeShapes(values).file);
	await place(drawing, 1, 0, { object: "Text Box 3" });
	expectDisabled(drawing, ["insert.page-break", "layout.section-break"]);
});
