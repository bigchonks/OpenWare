import { expect, test } from "vitest";
import {
	dialogSettings,
	expectSettings,
	newDocument,
	openFixture,
	paragraphAt,
	place,
	random,
	select,
	stylesIn,
	tableAt,
	textAt,
	textsIn,
	word,
} from "./support.ts";
import { openReport } from "./support-text.ts";

test("press.autoformat.plain", async () => {
	const values = random("press.autoformat.plain");
	const [plan, buy, eggs, today, one, two] = [1, 2, 3, 4, 5, 6].map(() => word(values));
	const lines = [plan, `${buy} -- and "${eggs}" ${today}.`, "", `* ${one}`, `* ${two}`];
	const tool = await newDocument();
	await tool.run("edit.paste", { text: lines.join("\n") });
	await tool.run("format.autoformat");
	expect(textsIn(tool)).toEqual([
		plan,
		`${buy} \u2013 and \u201C${eggs}\u201D ${today}.`,
		one,
		two,
	]);
	expect(stylesIn(tool).slice(0, 2)).toEqual(["Heading 1", "Body Text"]);
	expect([1, 2].map((number) => paragraphAt(tool, number).list)).toEqual([null, null]);
	for (const number of [3, 4]) {
		expect(paragraphAt(tool, number).list).toMatchObject({ label: "•", level: 1 });
	}
	await tool.run("edit.undo");
	expect(textsIn(tool)).toEqual(lines);
	expect(stylesIn(tool)).toEqual(lines.map(() => "Normal"));
	expect(lines.map((_, index) => paragraphAt(tool, index + 1).list)).toEqual(lines.map(() => null));
});

test("press.autoformat.selection", async () => {
	const values = random("press.autoformat.selection");
	const [one, two, three] = [1, 2, 3].map(() => word(values));
	const lines = [`* ${one}`, `* ${two}`, `* ${three}`];
	const tool = await newDocument();
	await tool.run("edit.paste", { text: lines.join("\n") });
	await select(tool, { paragraph: 2, start: 0, end: textAt(tool, 2).length });
	expect(await tool.run("format.autoformat")).toBe(1);
	expect(textsIn(tool)).toEqual([lines[0], two, lines[2]]);
	expect(paragraphAt(tool, 2).list).toMatchObject({ label: "•", level: 1 });
	for (const number of [1, 3]) {
		expect(paragraphAt(tool, number)).toMatchObject({ style: "Normal", list: null });
	}
});

test("press.autoformat.preserve", async () => {
	const { report, tool } = await openReport("press.autoformat.preserve");
	const table = tableAt(tool, 1);
	const lists = report.list.map((number) => paragraphAt(tool, number).list);
	await place(tool, 1);
	await tool.run("format.autoformat");
	expect(textsIn(tool)).toEqual(report.paragraphs.map((paragraph) => paragraph.text));
	const styles = stylesIn(tool);
	for (const { number, style } of report.paragraphs) {
		if (style !== "Normal") expect(styles[number - 1]).toBe(style);
	}
	expect(styles[2]).toBe("Body Text");
	expect(report.list.map((number) => paragraphAt(tool, number).list)).toEqual(lists);
	expect(tableAt(tool, 1)).toEqual(table);
});

test("press.autoformat.settings", async () => {
	const tool = await openFixture("fox.docx");
	await expectSettings(tool, "press.autoformat");
	const names = [
		...["headings", "listStyles", "bulletedLists", "otherStyles", "smartQuotes", "ordinals"],
		...["fractions", "hyphens", "boldItalic", "internetPaths", "preserveStyles"],
	];
	expect(await dialogSettings(tool, "format.autoformat")).toMatchObject(
		Object.fromEntries(names.map((name) => [name, true])),
	);
});
