import { expect, test } from "vitest";
import {
	expectCursor,
	expectNear,
	find,
	findAll,
	makeChapters,
	newDocument,
	numberAt,
	openFile,
	paragraphAt,
	place,
	random,
	saveDocx,
	stylesIn,
	textsIn,
	word,
} from "./support.ts";
import {
	expectDisabled,
	fileOf,
	footerOf,
	footersShown,
	headerOf,
	headersShown,
	makeSections,
	savedSection,
	sectionAt,
} from "./support-pages.ts";

test("press.headers.blank", async () => {
	const typed = word(random("press.headers.blank"));
	const tool = await newDocument();
	await tool.run("header.insert", { design: "Blank" });
	expect(textsIn(tool, headerOf())).toEqual(["[Type here]"]);
	expect(tool.state().selection.text).toBe("[Type here]");
	await tool.run("text.type", { text: typed });
	await tool.run("header.close");
	expect(headersShown(tool)).toEqual([typed]);
	expect(textsIn(tool)).toEqual([""]);
	expectCursor(tool, 1, 0);
	const saved = await saveDocx(tool);
	expect(savedSection(saved, 1).headers.primary).toBeDefined();
	expect(textsIn(saved, headerOf())).toEqual([typed]);
});

test("press.headers.every-page", async () => {
	const values = random("press.headers.every-page");
	const book = makeChapters(values, values.int(4, 6));
	const typed = word(values);
	const [paragraph, offset] = [values.int(5, 8), values.int(1, 9)];
	const tool = await openFile(book.file);
	await place(tool, paragraph, offset);
	await tool.run("header.edit-footer", { page: values.int(3, book.count) });
	await tool.run("text.type", { text: typed });
	await tool.run("header.close");
	expect(footersShown(tool)).toEqual(Array.from({ length: book.count }, () => typed));
	expectCursor(tool, paragraph, offset);
	expect(textsIn(tool)).toHaveLength(4 * book.count);
});

test("press.headers.design", async () => {
	const values = random("press.headers.design");
	const book = makeChapters(values, values.int(4, 7));
	const tool = await openFile(book.file);
	await tool.run("header.insert", { design: "Rule" });
	await tool.run("header.insert-footer", { design: "Byline" });
	const pages = Array.from({ length: book.count }, (_, index) => index + 1);
	expect(headersShown(tool)).toEqual(pages.map((page) => `[Document title]\t${page}`));
	for (const [index, footer] of footersShown(tool).entries()) {
		expect(footer.endsWith(`Page ${index + 1} of ${book.count}`), footer).toBe(true);
	}
	const { properties } = paragraphAt(await saveDocx(tool), 1, headerOf());
	const line = find(properties["w:pBdr"], "w:bottom");
	expectNear((numberAt(line, "w:sz") ?? 0) / 8, 0.5, 0.01, "the line below the header");
});

test("press.headers.replace-remove", async () => {
	const values = random("press.headers.replace-remove");
	const header = word(values);
	const text = `${word(values)}.`;
	const tool = await openFile(fileOf(values, { blocks: [text], page: { header } }));
	expect(headersShown(tool)).toEqual([header]);
	await tool.run("header.insert-footer", { design: "Blank" });
	await tool.run("header.close");
	await tool.run("header.insert", { design: "Blank (Three Columns)" });
	expect(headersShown(tool)).toEqual(["[Type here]\t[Type here]\t[Type here]"]);
	await tool.run("header.remove");
	expect(textsIn(tool, headerOf())).toEqual([""]);
	expect(stylesIn(tool, headerOf())).toEqual(["Header"]);
	expect(footersShown(tool)).toEqual(["[Type here]"]);
	expect(textsIn(tool)).toEqual([text]);
});

test("press.headers.linked", async () => {
	const values = random("press.headers.linked");
	const made = makeSections(values, [values.int(3, 5)]);
	const typed = word(values);
	const tool = await openFile(made.file);
	await tool.run("header.edit", { page: 2 });
	await tool.run("text.type", { text: typed });
	expect(headersShown(tool)).toEqual([typed, typed]);
	expect(sectionAt(tool, 2).linkedHeaders).toContain("primary");
	const { sections } = await saveDocx(tool);
	const references = sections.map(
		(section) =>
			findAll(section.xml, "w:headerReference").filter(
				(reference) => (reference.attributes["w:type"] ?? "default") === "default",
			).length,
	);
	expect(references).toEqual([1, 0]);
});

test("press.headers.navigate", async () => {
	const values = random("press.headers.navigate");
	const tool = await openFile(makeSections(values, [values.int(3, 5)]).file);
	const where = () => tool.state().selection.cursor?.in;
	await place(tool, 1, values.int(1, 5));
	await tool.run("header.edit", { page: 1 });
	expect(where()).toEqual(headerOf(1));
	await tool.run("header.next");
	expect(where()).toEqual(headerOf(2));
	expectDisabled(tool, ["header.next"]);
	await tool.run("header.edit-footer");
	expect(where()).toEqual(footerOf(2));
	await tool.run("header.previous");
	expect(where()).toEqual(footerOf(1));
	await tool.run("header.close");
	expect(where()).toBeNull();
	expectDisabled(tool, ["header.next", "header.previous", "header.close"]);
});
