import { expect, test } from "vitest";
import {
	dialogSettings,
	expectNear,
	expectSettings,
	find,
	isOn,
	makeDocument,
	makeLine,
	openFile,
	openFixture,
	paragraphAt,
	paragraphsIn,
	place,
	problemAfter,
	random,
	saveDocx,
	select,
	setting,
	TOLERANCE,
	textAt,
	textsIn,
	word,
} from "./support.ts";
import {
	expectMargins,
	expectSize,
	exportPdf,
	fileOf,
	makeSections,
	pageAt,
	savedSection,
	sectionAt,
} from "./support-pages.ts";

test("press.page-setup.point-forward", async () => {
	const values = random("press.page-setup.point-forward");
	const line = makeLine(values);
	const { text } = line.paragraph(1);
	const at = line.word(1, values.int(3, 5)).start;
	const [top, gutter] = [values.int(80, 140), values.int(10, 40)];
	const tool = await openFile(line.file);
	await place(tool, 1, at);
	await tool.run("layout.page-setup", {
		...{ top, gutter, verticalAlignment: "Centre" },
		applyTo: "This point forward",
	});
	expect(tool.state().document.sections).toHaveLength(2);
	expect(tool.state().pages).toHaveLength(2);
	expect(pageAt(tool, 1).text.trim()).toBe(text.slice(0, at).trim());
	expectMargins(sectionAt(tool, 1).margins, [72, 72, 72, 72], "section 1");
	expect(sectionAt(tool, 1).gutter).toBe(0);
	expect(textAt(tool, 2)).toBe(text.slice(at));
	expect(paragraphAt(tool, 2).page).toBe(2);
	expectNear(sectionAt(tool, 2).margins.top, top, TOLERANCE.length, "section 2's top margin");
	expectNear(sectionAt(tool, 2).gutter, gutter, TOLERANCE.length, "section 2's gutter");
	expect(sectionAt(tool, 2).verticalAlignment).toBe("Centre");
	const last = savedSection(await saveDocx(tool), 2);
	expect(find(last.xml, "w:vAlign")?.attributes["w:val"]).toBe("center");
});

test("press.page-setup.selected-text", async () => {
	const report = makeDocument(random("press.page-setup.selected-text"));
	const tool = await openFile(report.file);
	await select(tool, { paragraph: 4, start: 0, to: 6, end: 0 });
	await tool.run("layout.page-setup", { orientation: "Landscape", applyTo: "Selected text" });
	const { sections } = tool.state().document;
	expect(sections.map(({ first, last }) => [first, last])).toEqual([
		[1, 3],
		[4, 5],
		[6, 11],
	]);
	expect(sections.map((section) => section.orientation)).toEqual([
		"portrait",
		"landscape",
		"portrait",
	]);
	expect(textsIn(tool)).toEqual(report.paragraphs.map((paragraph) => paragraph.text));
	expect(paragraphsIn(tool).map((paragraph) => paragraph.page)).toEqual([
		1, 1, 1, 2, 2, 3, 3, 3, 3, 3, 3,
	]);
	expectSize(pageAt(tool, 1), 595.3, 841.9, "page 1");
	expectSize(pageAt(tool, 2), 841.9, 595.3, "page 2");
	expectSize(pageAt(tool, 3), 595.3, 841.9, "page 3");
});

test("press.page-setup.odd-start", async () => {
	const values = random("press.page-setup.odd-start");
	const tool = await openFile(makeSections(values, [values.int(3, 5)]).file);
	await place(tool, 2);
	await tool.run("layout.page-setup", { sectionStart: "Odd page", applyTo: "This section" });
	expect(tool.state().pages).toHaveLength(3);
	expect(pageAt(tool, 2).text).toBe("");
	expect(paragraphAt(tool, 2).page).toBe(3);
	expect(savedSection(await saveDocx(tool), 2).type).toBe("oddPage");
	await tool.run("layout.page-setup", { sectionStart: "Continuous", applyTo: "This section" });
	expect(tool.state().pages).toHaveLength(1);
});

test("press.page-setup.book-fold", async () => {
	const values = random("press.page-setup.book-fold");
	const words: string[] = [];
	for (let page = 1; page <= 4; page++) words.push(word(values, words));
	const blocks = words.map((text, index) => (index < 3 ? `${text}\f` : text));
	const tool = await openFile(fileOf(values, { blocks }));
	expect(tool.state().pages).toHaveLength(4);
	await tool.run("layout.page-setup", { multiplePages: "Book fold" });
	const { pages } = tool.state();
	expect(pages).toHaveLength(4);
	for (const page of pages) expectSize(page, 420.95, 595.3, "a page");
	expect(isOn(setting(await saveDocx(tool), "w:bookFoldPrinting"))).toBe(true);
	const pdf = await exportPdf(tool);
	expect(pdf.pages).toHaveLength(2);
	for (const sheet of pdf.pages) expectSize(sheet, 841.9, 595.3, "a sheet");
	const held = pdf.pages.map((sheet) => words.filter((text) => sheet.text.includes(text)));
	const [one, two, three, four] = words;
	expect(held).toEqual([
		[one, four],
		[two, three],
	]);
});

test("press.page-setup.problems", async () => {
	const values = random("press.page-setup.problems");
	const tool = await openFile(makeDocument(values).file);
	const wide = { left: values.int(290, 320), right: values.int(290, 320) };
	const tall = { top: values.int(480, 520), bottom: values.int(340, 380) };
	for (const [settings, problem] of [
		[wide, "The left and right margins are too large for the page."],
		[tall, "The top and bottom margins are too large for the page."],
	] as const) {
		expect(await problemAfter(tool, () => tool.run("layout.page-setup", settings))).toBe(problem);
		expectMargins(sectionAt(tool, 1).margins, [72, 72, 72, 72], "after the problem");
		expectSize(pageAt(tool, 1), 595.3, 841.9, "after the problem");
	}
	const [width, height] = [values.int(350, 500), values.int(260, 340)];
	await tool.run("layout.page-setup", { paperSize: "Custom size", width, height });
	for (const page of tool.state().pages) {
		expectSize(page, width, height, "a page of the custom size");
		expectMargins(page.margins, [72, 72, 72, 72], "a page of the custom size");
	}
});

test("press.page-setup.settings", async () => {
	const tool = await openFixture("report.docx");
	await place(tool, 3);
	await expectSettings(tool, "press.page-setup");
	const letter = await dialogSettings(tool, "layout.page-setup", { paperSize: "Letter" });
	expect(letter).toMatchObject({ width: 612, height: 792 });
	const turned = await dialogSettings(tool, "layout.page-setup", {
		paperSize: "Letter",
		orientation: "Landscape",
	});
	expect(turned).toMatchObject({ width: 792, height: 612 });
});
