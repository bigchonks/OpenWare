import { expect, test } from "vitest";
import {
	type DocSpec,
	dialogSettings,
	expectSettings,
	find,
	makeChapters,
	numberAt,
	openFile,
	openFixture,
	place,
	random,
	saveDocx,
} from "./support.ts";
import {
	fileOf,
	footersShown,
	makeSections,
	NUMBER_CENTRE,
	savedSection,
} from "./support-pages.ts";

const ROMAN = [
	...([
		["xl", 40],
		["x", 10],
		["ix", 9],
	] as const),
	...([
		["v", 5],
		["iv", 4],
		["i", 1],
	] as const),
] as const;

/** A number up to 49 in small Roman numerals. */
function roman(number: number): string {
	let [left, text] = [number, ""];
	for (const [digits, value] of ROMAN) {
		while (left >= value) {
			text += digits;
			left -= value;
		}
	}
	return text;
}

const footer = { footer: NUMBER_CENTRE };

test("press.page-number-formats.roman", async () => {
	const values = random("press.page-number-formats.roman");
	const book = makeChapters(values, values.int(4, 6));
	const startAt = values.int(2, 40);
	const tool = await openFile(fileOf(values, { ...book.spec, page: footer }));
	await tool.run("insert.page-number-format", {
		...{ format: "i, ii, iii", numbering: "Start at" },
		startAt,
	});
	const expected = Array.from({ length: book.count }, (_, index) => roman(startAt + index));
	expect(footersShown(tool)).toEqual(expected);
	const written = find(savedSection(await saveDocx(tool), 1).xml, "w:pgNumType");
	expect(written?.attributes["w:fmt"]).toBe("lowerRoman");
	expect(numberAt(written, "w:start")).toBe(startAt);
	expect(tool.state().status).toBe(`Page 1 of ${book.count}`);
});

test("press.page-number-formats.sections", async () => {
	const values = random("press.page-number-formats.sections");
	const tool = await openFile(makeSections(values, [values.int(3, 5)], [footer]).file);
	await place(tool, 2);
	expect(footersShown(tool)).toEqual(["1", "2"]);
	const other = values.int(3, 99);
	for (const startAt of [1, other]) {
		await tool.run("insert.page-number-format", { numbering: "Start at", startAt });
		expect(footersShown(tool)).toEqual(["1", String(startAt)]);
	}
	await tool.run("insert.page-number-format", { numbering: "Continue from previous section" });
	expect(footersShown(tool)).toEqual(["1", "2"]);
});

test("press.page-number-formats.chapter", async () => {
	const values = random("press.page-number-formats.chapter");
	const book = makeChapters(values, values.int(4, 6));
	const numbered = values.int(1, 3);
	const blocks: DocSpec["blocks"] = book.spec.blocks.map((block, index) =>
		typeof block === "object" && "text" in block && index % 4 === 0 && index < 4 * numbered
			? { ...block, list: "numbers" }
			: block,
	);
	const tool = await openFile(fileOf(values, { ...book.spec, blocks, page: footer }));
	// A page without a numbered heading has the number of the last one before it.
	const pages = Array.from({ length: book.count }, (_, index) => index + 1);
	const expected = (separator: string) =>
		pages.map((page) => `${Math.min(page, numbered)}${separator}${page}`);
	await tool.run("insert.page-number-format", { chapter: true });
	expect(footersShown(tool)).toEqual(expected("-"));
	const written = find(savedSection(await saveDocx(tool), 1).xml, "w:pgNumType");
	expect(numberAt(written, "w:chapStyle")).toBe(1);
	await tool.run("insert.page-number-format", { chapter: true, separator: "colon" });
	expect(footersShown(tool)).toEqual(expected(":"));
});

test("press.page-number-formats.no-chapter", async () => {
	const values = random("press.page-number-formats.no-chapter");
	const book = makeChapters(values, values.int(4, 7));
	const tool = await openFile(fileOf(values, { ...book.spec, page: footer }));
	await tool.run("insert.page-number-format", { chapter: true, format: "- 1 -, - 2 -, - 3 -" });
	const expected = Array.from({ length: book.count }, (_, index) => `- ${index + 1} -`);
	expect(footersShown(tool)).toEqual(expected);
});

test("press.page-number-formats.settings", async () => {
	const tool = await openFixture("report.docx");
	await expectSettings(tool, "press.page-number-formats");
	await tool.run("insert.page-number-format", { numbering: "Start at", startAt: 5 });
	expect(await dialogSettings(tool, "insert.page-number-format")).toMatchObject({
		numbering: "Start at",
		startAt: 5,
	});
});
