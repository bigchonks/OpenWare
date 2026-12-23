import { expect, test } from "vitest";
import type { Random } from "../../harness/seed.ts";
import {
	type BlockSpec,
	dialogSettings,
	expectSettings,
	find,
	isOn,
	makeChapters,
	numberAt,
	openFile,
	openFixture,
	type Press,
	paragraphAt,
	paragraphsIn,
	place,
	random,
	saveDocx,
	word,
} from "./support.ts";
import { fileOf, makeSections, savedSection } from "./support-pages.ts";

/** A document of short paragraphs, each on a line of its own: a heading, then two words each. */
function shortLines(values: Random, count: number, table?: number) {
	const line = () => `${word(values)} ${word(values).toLowerCase()}`;
	const blocks: BlockSpec[] = Array.from({ length: count }, (_, index) =>
		index === 0 ? { text: line(), style: "Heading 1" } : line(),
	);
	if (table !== undefined)
		blocks.splice(table, 0, {
			rows: [
				[line(), line()],
				[line(), line()],
			],
		});
	return fileOf(values, { blocks });
}

/** The line number beside each body paragraph's first line. */
const numbers = (tool: Press) => paragraphsIn(tool).map((paragraph) => paragraph.lineNumber);

test("press.line-numbers.continuous", async () => {
	const values = random("press.line-numbers.continuous");
	const count = values.int(8, 12);
	const tool = await openFile(shortLines(values, count, values.int(4, count - 1)));
	await tool.run("layout.line-numbers", { mode: "continuous" });
	expect(numbers(tool)).toEqual(Array.from({ length: count }, (_, index) => index + 1));
	const written = find(savedSection(await saveDocx(tool), 1).xml, "w:lnNumType");
	expect(numberAt(written, "w:countBy")).toBe(1);
	expect(written?.attributes["w:restart"]).toBe("continuous");
});

test("press.line-numbers.restart", async () => {
	const values = random("press.line-numbers.restart");
	const book = makeChapters(values, values.int(3, 5));
	const tool = await openFile(book.file);
	await tool.run("layout.line-numbers", { mode: "restart-each-page" });
	for (let page = 1; page <= book.count; page++) {
		expect(paragraphAt(tool, 4 * page - 3).lineNumber, `the first line of page ${page}`).toBe(1);
	}
	await tool.run("layout.line-numbers", { mode: "restart-each-section" });
	expect(paragraphAt(tool, 5).lineNumber).toBeGreaterThanOrEqual(5);
	await tool.run("layout.line-numbers", { mode: "none" });
	expect(numbers(tool).filter((number) => number !== null)).toEqual([]);
});

test("press.line-numbers.suppress", async () => {
	const values = random("press.line-numbers.suppress");
	const left = values.int(2, 5);
	const tool = await openFile(shortLines(values, 7));
	await tool.run("layout.line-numbers", { mode: "continuous" });
	await place(tool, left);
	await tool.run("layout.suppress-line-numbers");
	const around = () => [left, left + 1].map((number) => paragraphAt(tool, number).lineNumber);
	expect(around()).toEqual([null, left]);
	const saved = paragraphAt(await saveDocx(tool), left);
	expect(isOn(saved.properties["w:suppressLineNumbers"])).toBe(true);
	await tool.run("layout.suppress-line-numbers");
	expect(around()).toEqual([left, left + 1]);
});

test("press.line-numbers.section", async () => {
	const values = random("press.line-numbers.section");
	const continuous = { properties: ['<w:lnNumType w:countBy="1" w:restart="continuous"/>'] };
	const made = makeSections(values, [values.int(3, 5)], [continuous, continuous]);
	const tool = await openFile(made.file);
	expect(numbers(tool)).toEqual([1, 2]);
	await place(tool, 2);
	await tool.run("layout.line-numbers", { mode: "restart-each-section" });
	expect(numbers(tool)).toEqual([1, 1]);
	await place(tool, 1);
	await tool.run("layout.line-numbers", { mode: "none" });
	expect(numbers(tool)).toEqual([null, 1]);
});

test("press.line-numbers.options", async () => {
	const values = random("press.line-numbers.options");
	const countBy = values.int(3, 5);
	const startAt = countBy * values.int(2, 9);
	const count = countBy + 3;
	const tool = await openFile(shortLines(values, count));
	await tool.run("layout.line-numbering-options", {
		...{ add: true, startAt, countBy },
		numbering: "Continuous",
	});
	const expected = Array.from({ length: count }, (_, index) =>
		index % countBy === 0 ? startAt + index : null,
	);
	expect(numbers(tool)).toEqual(expected);
});

test("press.line-numbers.settings", async () => {
	const tool = await openFixture("report.docx");
	await expectSettings(tool, "press.line-numbers");
	await tool.run("layout.line-numbers", { mode: "continuous" });
	expect(await dialogSettings(tool, "layout.line-numbering-options")).toMatchObject({
		add: true,
		numbering: "Continuous",
	});
});
