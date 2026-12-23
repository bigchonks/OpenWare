import { expect, test } from "vitest";
import {
	descendants,
	dialogSettings,
	expectCursor,
	expectSettings,
	findAll,
	makeChapters,
	makeDocument,
	makeLine,
	openFile,
	openFixture,
	paragraphAt,
	place,
	placeAtEnd,
	problemAfter,
	random,
	saveDocx,
	stylesIn,
	textAt,
	textIn,
	textsIn,
	word,
} from "./support.ts";
import { codesOf, headingsOf, plainCode } from "./support-references.ts";

test("press.contents.automatic", async () => {
	const values = random("press.contents.automatic");
	const book = makeChapters(values, values.int(4, 6));
	const headings = headingsOf(book);
	const tool = await openFile(book.file);
	await place(tool, 1);
	await tool.run("reference.contents", { design: "Automatic Table 1" });
	const count = headings.length + 1;
	expect(textsIn(tool).slice(0, count)).toEqual([
		"Contents",
		...headings.map(({ text, chapter }) => `${text}\t${chapter + 1}`),
	]);
	expect(stylesIn(tool).slice(0, count)).toEqual([
		"TOC Heading",
		...headings.map(({ level }) => `TOC ${level}`),
	]);
	expect(tool.state().pages).toHaveLength(book.count + 1);
	expect(textAt(tool, count + 1)).toBe(headings[0]?.text);
});

test("press.contents.saved", async () => {
	const values = random("press.contents.saved");
	const book = makeChapters(values, values.int(4, 6));
	const headings = headingsOf(book);
	const tool = await openFile(book.file);
	await place(tool, 1);
	await tool.run("reference.contents", { design: "Automatic Table 1" });
	const saved = await saveDocx(tool);
	const tables = descendants(saved.document, "w:sdt").filter((control) =>
		descendants(control, "w:docPartGallery").some(
			(gallery) => gallery.attributes["w:val"] === "Table of Contents",
		),
	);
	expect(tables).toHaveLength(1);
	const codes = descendants(tables[0], "w:instrText").map(textIn).join("");
	expect(plainCode(codes)).toContain('TOC \\o "1-3" \\h \\z \\u');
	expect(codesOf(saved, "TOC")).toEqual(['TOC \\o "1-3" \\h \\z \\u']);
	for (const [index, heading] of headings.entries()) {
		const entry = index + 2;
		const link = saved.links.find(
			(each) => each.paragraph === entry && each.in === null && each.text.includes(heading.text),
		);
		expect(link?.anchor, `the link of ${heading.text}`).toMatch(/^_Toc\d{9}$/);
		const marked = saved.bookmarks.find((bookmark) => bookmark.name === link?.anchor);
		expect(marked?.paragraph).toBe(headings.length + 1 + heading.number);
		const pages = saved.fields.filter((field) => field.paragraph === entry);
		expect(pages.map((field) => plainCode(field.code).split(" ").slice(0, 2))).toContainEqual([
			"PAGEREF",
			link?.anchor,
		]);
		const stops = findAll(paragraphAt(saved, entry).properties["w:tabs"], "w:tab");
		expect(
			stops.map((stop) => [stop.attributes["w:val"], stop.attributes["w:leader"]]),
		).toContainEqual([expect.stringMatching(/^(right|end)$/), "dot"]);
	}
});

test("press.contents.update", async () => {
	const values = random("press.contents.update");
	const book = makeChapters(values, values.int(4, 6));
	const headings = headingsOf(book);
	const changed = values.int(2, book.count);
	const typed = word(values);
	const tool = await openFile(book.file);
	await place(tool, 1);
	await tool.run("reference.contents", { design: "Automatic Table 1" });
	const heading = headings.length + 1 + 4 * changed - 3;
	await placeAtEnd(tool, heading);
	await tool.run("text.type", { text: ` ${typed}` });
	await place(tool, heading - 1);
	await tool.run("insert.page-break");
	const entries = (title: string) =>
		headings.map(({ text, chapter, level }) => {
			const shown = chapter === changed && level === 1 ? title : text;
			return `${shown}\t${chapter + (chapter < changed ? 1 : 2)}`;
		});
	const old = book.paragraph(4 * changed - 3).text;
	await tool.run("reference.update-contents", { what: "Update page numbers only" });
	expect(textsIn(tool).slice(1, headings.length + 1)).toEqual(entries(old));
	await tool.run("reference.update-contents", { what: "Update entire table" });
	expect(textsIn(tool).slice(1, headings.length + 1)).toEqual(entries(`${old} ${typed}`));
});

test("press.contents.empty", async () => {
	const line = makeLine(random("press.contents.empty"));
	const { text } = line.paragraph(1);
	const none = "No table of contents entries found.";
	const tool = await openFile(line.file);
	await placeAtEnd(tool, 1);
	expect(await problemAfter(tool, () => tool.run("reference.update-contents"))).toBe(
		"There is no table of contents to update.",
	);
	await tool.run("reference.contents", { design: "Automatic Table 2" });
	expect(textsIn(tool).slice(0, 3)).toEqual([text, "Table of Contents", none]);
	await tool.run("reference.remove-contents");
	const left = textsIn(tool);
	expect(left.filter((each) => each !== "")).toEqual([text]);
	await placeAtEnd(tool, 1);
	await tool.run("reference.contents", { design: "Manual Table" });
	expect(textsIn(tool)).toHaveLength(left.length + 7);
	expect(textsIn(tool).slice(0, 3)).toEqual([
		text,
		"Table of Contents",
		"Type chapter title (level 1)\t1",
	]);
	expect(tool.state().fields).toEqual([]);
});

test("press.contents.add-text", async () => {
	const report = makeDocument(random("press.contents.add-text"));
	const [first, second, removed, added] = [2, 4, 6, 10].map(
		(number) => report.paragraph(number).text,
	);
	const tool = await openFile(report.file);
	await place(tool, 1);
	await tool.run("reference.contents", { design: "Automatic Table 1" });
	const before = textsIn(tool).indexOf(report.paragraph(1).text);
	expect(before).toBe(4);
	await place(tool, before + 10);
	await tool.run("reference.add-text", { level: 2 });
	await place(tool, before + 6);
	await tool.run("reference.add-text", { level: "none" });
	await tool.run("reference.update-contents", { what: "Update entire table" });
	const entries = textsIn(tool).slice(1, 4);
	expect(entries.map((entry) => entry.split("\t")[0])).toEqual([first, second, added]);
	expect(stylesIn(tool).slice(1, 4)).toEqual(["TOC 1", "TOC 2", "TOC 2"]);
	expect(textAt(tool, before + 1)).toBe(report.paragraph(1).text);
	expect(paragraphAt(tool, before + 10).style).toBe("Heading 2");
	expect(paragraphAt(tool, before + 6).style).toBe("Normal");
	expect(textAt(tool, before + 6)).toBe(removed);
	await place(tool, 4, 2);
	await tool.run("edit.open-link");
	expectCursor(tool, before + 10, 0);
});

test("press.contents.settings", async () => {
	const tool = await openFixture("long.docx");
	await place(tool, 1);
	await tool.run("reference.contents", { design: "Automatic Table 1" });
	await place(tool, 2, 1);
	await expectSettings(tool, "press.contents");
	expect(await dialogSettings(tool, "reference.update-contents")).toMatchObject({
		what: "Update page numbers only",
	});
});
