import { expect, test } from "vitest";
import {
	expectNear,
	makeChapters,
	newDocument,
	objectNamed,
	openFile,
	paragraphsIn,
	place,
	placeAtEnd,
	random,
	saveDocx,
	TOLERANCE,
	textAt,
	textsIn,
	word,
} from "./support.ts";
import {
	expectDisabled,
	fieldsNamed,
	fileOf,
	footerOf,
	footersShown,
	headerOf,
	headersShown,
	pageAt,
	savedSection,
} from "./support-pages.ts";

test("press.page-numbers.bottom", async () => {
	const tool = await newDocument();
	await tool.run("insert.page-number", { position: "bottom", design: "Number Centre" });
	expect(footersShown(tool)).toEqual(["1"]);
	expect(paragraphsIn(tool, footerOf()).map((paragraph) => paragraph.align)).toEqual(["centre"]);
	const saved = await saveDocx(tool);
	expect(savedSection(saved, 1).footers.primary).toBeDefined();
	expect(fieldsNamed(saved, "PAGE", footerOf())).toHaveLength(1);
});

test("press.page-numbers.x-of-y", async () => {
	const values = random("press.page-numbers.x-of-y");
	const book = makeChapters(values, values.int(4, 7));
	const pages = Array.from({ length: book.count }, (_, index) => index + 1);
	const tool = await openFile(book.file);
	await tool.run("insert.page-number", { position: "bottom", design: "Page X of Y" });
	expect(footersShown(tool)).toEqual(pages.map((page) => `Page ${page} of ${book.count}`));
	await tool.run("insert.page-number", { position: "bottom", design: "Number Right" });
	expect(footersShown(tool)).toEqual(pages.map(String));
	expect(paragraphsIn(tool, footerOf()).map((paragraph) => paragraph.align)).toEqual(["right"]);
});

test("press.page-numbers.keeps-text", async () => {
	const values = random("press.page-numbers.keeps-text");
	const header = word(values);
	const tool = await openFile(fileOf(values, { blocks: [`${word(values)}.`], page: { header } }));
	await tool.run("insert.page-number", { position: "top", design: "Number Centre" });
	expect(headersShown(tool)).toEqual([`1\n${header}`]);
	const [number, ...rest] = paragraphsIn(tool, headerOf());
	expect(number?.align).toBe("centre");
	expect(rest).toHaveLength(1);
	await tool.run("insert.remove-page-numbers");
	expect(textsIn(tool, headerOf())).toEqual([header]);
});

test("press.page-numbers.margins", async () => {
	const values = random("press.page-numbers.margins");
	const book = makeChapters(values, values.int(3, 6));
	const tool = await openFile(book.file);
	await tool.run("insert.page-number", { position: "margins", design: "Side Right" });
	const pages = Array.from({ length: book.count }, (_, index) => index + 1);
	const shown = tool.state().pages.map((page) => page.headerObjects.map(({ text }) => text));
	expect(shown).toEqual(pages.map((page) => [String(page)]));
	const name = pageAt(tool, 2).headerObjects[0]?.name ?? "";
	const box = objectNamed(tool, name);
	expect(box.kind).toBe("text-box");
	expectNear(box.width, 40, TOLERANCE.length, "the text box's width");
	expectNear(box.height, 40, TOLERANCE.length, "the text box's height");
	expect(box.left).toBeGreaterThanOrEqual(523.3 - TOLERANCE.about);
	expect(box.left + box.width).toBeLessThanOrEqual(595.3 + TOLERANCE.about);
	expect(textsIn(tool)).toHaveLength(4 * book.count);
	expect(fieldsNamed(await saveDocx(tool), "PAGE")).toHaveLength(1);
});

const two = (value: number) => String(value).padStart(2, "0");
const dateOf = (now: Date) =>
	`${two(now.getDate())}/${two(now.getMonth() + 1)}/${now.getFullYear()}`;
const timeOf = (now: Date) => `${two(now.getHours())}:${two(now.getMinutes())}`;

test("press.page-numbers.fields", async () => {
	const values = random("press.page-numbers.fields");
	const book = makeChapters(values, values.int(3, 6));
	const page = values.int(2, book.count);
	const heading = 4 * page - 3;
	const tool = await openFile(book.file);
	await placeAtEnd(tool, heading);
	const before = new Date();
	for (const field of ["field.page", "field.date", "field.time"]) {
		await tool.run("text.type", { text: " " });
		await tool.run(field);
	}
	const text = textAt(tool, heading);
	// The minute, or the day, may have changed on the way.
	const clocks = [before, new Date()];
	const start = `${book.paragraph(heading).text} ${page}`;
	const possible = clocks.flatMap((day) =>
		clocks.map((time) => `${start} ${dateOf(day)} ${timeOf(time)}`),
	);
	expect(possible).toContain(text);
	const saved = await saveDocx(tool);
	for (const name of ["PAGE", "DATE", "TIME"]) {
		const found = fieldsNamed(saved, name, null).map((field) => field.paragraph);
		expect(found, name).toEqual([heading]);
	}
});

test("press.page-numbers.disabled", async () => {
	const values = random("press.page-numbers.disabled");
	const [body, note] = [word(values), word(values)];
	const tool = await openFile(fileOf(values, { blocks: [{ text: [body, { footnote: note }] }] }));
	const inNote = { footnote: 1 };
	await place(tool, 1, textAt(tool, 1, inNote).length, inNote);
	expectDisabled(tool, ["insert.page-number", "insert.remove-page-numbers"]);
	await tool
		.run("insert.page-number", { position: "bottom", design: "Number Left" })
		.catch(() => undefined);
	expect(footersShown(tool)).toEqual([""]);
});
