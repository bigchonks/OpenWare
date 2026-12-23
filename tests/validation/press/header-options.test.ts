import { expect, test } from "vitest";
import {
	type DocSpec,
	descendants,
	dialogSettings,
	expectNear,
	expectSettings,
	find,
	isOn,
	makeChapters,
	makeDocument,
	numberAt,
	openFile,
	openFixture,
	random,
	saveDocx,
	setting,
	textsIn,
	word,
} from "./support.ts";
import {
	expectDisabled,
	fieldsNamed,
	fileOf,
	headerOf,
	headersShown,
	makeSections,
	savedSection,
	sectionAt,
} from "./support-pages.ts";

test("press.header-options.first-page", async () => {
	const values = random("press.header-options.first-page");
	const book = makeChapters(values, values.int(3, 6));
	const every = word(values);
	const first = word(values, [every]);
	const tool = await openFile(fileOf(values, { ...book.spec, page: { header: every } }));
	const rest = Array.from({ length: book.count - 1 }, () => every);
	await tool.run("header.different-first-page", { on: true });
	expect(headersShown(tool)).toEqual(["", ...rest]);
	await tool.run("header.edit", { page: 1 });
	await tool.run("text.type", { text: first });
	expect(headersShown(tool)).toEqual([first, ...rest]);
	const saved = savedSection(await saveDocx(tool), 1);
	expect(saved.firstPageDiffers).toBe(true);
	expect(Object.keys(saved.headers)).toEqual(expect.arrayContaining(["first", "primary"]));
	await tool.run("header.different-first-page", { on: false });
	expect(headersShown(tool)).toEqual([every, ...rest]);
});

test("press.header-options.odd-even", async () => {
	const values = random("press.header-options.odd-even");
	const book = makeChapters(values, values.int(4, 6));
	const odd = word(values);
	const even = word(values, [odd]);
	// The section break ends the paragraph before chapter 3, whose heading then starts page 3.
	const blocks: DocSpec["blocks"] = book.spec.blocks.map((block, index) =>
		index === 7 && typeof block === "string" ? { text: block, section: { header: odd } } : block,
	);
	const tool = await openFile(fileOf(values, { blocks }));
	const pages = Array.from({ length: book.count }, (_, index) => index + 1);
	expect(headersShown(tool)).toEqual(pages.map(() => odd));
	await tool.run("header.edit", { page: 1 });
	await tool.run("header.different-odd-even", { on: true });
	await tool.run("header.edit", { page: 2 });
	await tool.run("text.type", { text: even });
	expect(headersShown(tool)).toEqual(pages.map((page) => (page % 2 === 1 ? odd : even)));
	expect(isOn(setting(await saveDocx(tool), "w:evenAndOddHeaders"))).toBe(true);
});

test("press.header-options.unlink", async () => {
	const values = random("press.header-options.unlink");
	const shared = word(values);
	const own = word(values, [shared]);
	const made = makeSections(values, [values.int(3, 5)], [{ header: shared }]);
	const tool = await openFile(made.file);
	await tool.run("header.edit", { page: 2 });
	await tool.run("header.link-to-previous", { on: false });
	expect(headersShown(tool)).toEqual([shared, shared]);
	await tool.run("select.all");
	await tool.run("text.delete");
	await tool.run("text.type", { text: own });
	expect(headersShown(tool)).toEqual([shared, own]);
	expect(sectionAt(tool, 2).linkedHeaders).not.toContain("primary");
	expect(sectionAt(tool, 2).linkedFooters).toContain("primary");
	const saved = await saveDocx(tool);
	for (const section of [1, 2]) {
		expect(savedSection(saved, section).headers.primary, `section ${section}`).toBeDefined();
	}
});

test("press.header-options.link", async () => {
	const values = random("press.header-options.link");
	const one = word(values);
	const two = word(values, [one]);
	const made = makeSections(values, [values.int(3, 5)], [{ header: one }, { header: two }]);
	const tool = await openFile(made.file);
	await tool.run("header.edit", { page: 2 });
	await expect(tool.run("header.link-to-previous", { on: true })).rejects.toThrow(
		"Do you want to delete this header and use the previous section's?",
	);
	expect(headersShown(tool)).toEqual([one, two]);
	await tool.run("header.link-to-previous", { on: true, confirm: true });
	expect(headersShown(tool)).toEqual([one, one]);
	await tool.run("header.edit", { page: 1 });
	expectDisabled(tool, ["header.link-to-previous"]);
});

test("press.header-options.tab-info", async () => {
	const values = random("press.header-options.tab-info");
	const { file } = makeDocument(values);
	const distance = values.int(40, 60);
	const tool = await openFile(file);
	await tool.run("header.edit", { page: 1 });
	await tool.run("header.alignment-tab", { alignment: "Right" });
	await tool.run("header.document-info", { item: "file-name" });
	await tool.run("header.position", { header: distance });
	expect(tool.state().documentTextShown).toBe(true);
	await tool.run("header.show-document-text", { on: false });
	expect(tool.state().documentTextShown).toBe(false);
	expect(headersShown(tool)).toEqual([`\t${file.name}`]);
	const saved = await saveDocx(tool);
	expect(textsIn(saved, headerOf())).toEqual([`\t${file.name}`]);
	const header = savedSection(saved, 1).headers.primary;
	const [tab, ...others] = descendants(header?.xml, "w:ptab");
	expect(others).toEqual([]);
	expect(tab?.attributes).toMatchObject({ "w:alignment": "right", "w:relativeTo": "margin" });
	expect(fieldsNamed(saved, "FILENAME", headerOf())).toHaveLength(1);
	const margins = find(savedSection(saved, 1).xml, "w:pgMar");
	expectNear(numberAt(margins, "w:header"), distance * 20, 2, "w:header");
	expect(numberAt(margins, "w:top")).toBe(1440);
	await tool.run("header.close");
	expect(tool.state().documentTextShown).toBe(true);
});

test("press.header-options.settings", async () => {
	const tool = await openFixture("report.docx");
	await tool.run("header.edit", { page: 1 });
	await expectSettings(tool, "press.header-options");
	await tool.run("header.position", { header: 50 });
	const opened = await dialogSettings(tool, "header.position");
	expectNear(Number(opened.header), 50, 0.1, "Header Position from Top");
	expectNear(Number(opened.footer), 35.4, 0.1, "Footer Position from Bottom");
});
