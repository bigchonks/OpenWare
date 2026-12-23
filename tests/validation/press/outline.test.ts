import { expect, test } from "vitest";
import {
	expectCursor,
	makeDocument,
	openFile,
	type Press,
	paragraphAt,
	paragraphsIn,
	place,
	random,
	saveDocx,
	selectText,
	stylesIn,
	tableAt,
	tableCount,
	tableTexts,
	textsIn,
} from "./support.ts";
import { expectDisabled } from "./support-pages.ts";

/** The numbers of the body paragraphs that show. */
const shown = (tool: Press) =>
	paragraphsIn(tool).flatMap((paragraph, index) => (paragraph.folded ? [] : [index + 1]));

test("press.outline.levels", async () => {
	const tool = await openFile(makeDocument(random("press.outline.levels")).file);
	const others = () => stylesIn(tool).filter((_, index) => index !== 3);
	const before = others();
	await place(tool, 4);
	await tool.run("view.outline");
	expect(tool.state().view).toBe("outline");
	const read: string[] = [];
	for (const [command, args] of [
		["outline.promote", {}],
		["outline.demote", {}],
		["outline.demote", {}],
		["outline.set-level", { level: "body" }],
	] as const) {
		await tool.run(command, args);
		read.push(paragraphAt(tool, 4).style);
	}
	expect(read).toEqual(["Heading 1", "Heading 2", "Heading 3", "Normal"]);
	expect(others()).toEqual(before);
});

test("press.outline.body-text", async () => {
	const values = random("press.outline.body-text");
	const report = makeDocument(values);
	const tool = await openFile(report.file);
	const chosen = report.word(3, values.int(2, 8)).text;
	await selectText(tool, 3, chosen);
	await tool.run("outline.promote");
	expect(paragraphAt(tool, 3).style).toBe("Heading 1");
	await tool.run("edit.undo");
	expect(paragraphAt(tool, 3).style).toBe("Normal");
	await selectText(tool, 3, chosen);
	await tool.run("outline.demote");
	expect(paragraphAt(tool, 3).style).toBe("Heading 2");
});

test("press.outline.move", async () => {
	const report = makeDocument(random("press.outline.move"));
	const tool = await openFile(report.file);
	const [title = "", ...texts] = textsIn(tool);
	const introduction = texts.slice(0, 4);
	const [results = "", north = "", south = "", west = "", ...rest] = texts.slice(4);
	await tool.run("view.outline");
	await place(tool, 8);
	await tool.run("outline.move-down");
	const list = [north, west, south];
	expect(textsIn(tool)).toEqual([title, ...introduction, results, ...list, ...rest]);
	await tool.run("outline.show-level", { level: 1 });
	await place(tool, 6);
	await tool.run("outline.move-up");
	expect(textsIn(tool)).toEqual([title, results, ...list, ...rest, ...introduction]);
	const table = tool.state().body.findIndex((block) => block.kind === "table");
	expect(table, "the blocks before Table 1").toBe(6);
});

test("press.outline.show-level", async () => {
	const report = makeDocument(random("press.outline.show-level"));
	const tool = await openFile(report.file);
	const texts = textsIn(tool);
	await tool.run("view.outline");
	for (const [level, expected] of [
		[1, [2, 6]],
		[2, [2, 4, 6]],
		["all", texts.map((_, index) => index + 1)],
	] as const) {
		await tool.run("outline.show-level", { level });
		expect(shown(tool), `level ${level}`).toEqual(expected);
		expect(textsIn(tool)).toEqual(texts);
		expect(tableCount(tool)).toBe(1);
	}
});

test("press.outline.collapse", async () => {
	const report = makeDocument(random("press.outline.collapse"));
	const tool = await openFile(report.file);
	await place(tool, 2);
	await tool.run("outline.collapse");
	expect(shown(tool)).toEqual([1, 2, 6, 7, 8, 9, 10, 11]);
	const saved = await saveDocx(tool);
	expect(textsIn(saved)).toEqual(report.paragraphs.map((paragraph) => paragraph.text));
	expectDisabled(tool, ["outline.expand"], false);
	await tool.run("outline.expand");
	expect(shown(tool)).toHaveLength(11);
	expectDisabled(tool, ["outline.expand"]);
});

test("press.outline.rows", async () => {
	const { file, table } = makeDocument(random("press.outline.rows"));
	const tool = await openFile(file);
	const [region = [], north = [], south = []] = table;
	const rows = () => tableTexts(tableAt(tool, 1));
	await place(tool, 1, 0, { table: 1, row: 3, column: 1 });
	const orders = [
		[region, south, north],
		[south, region, north],
		[south, region, north],
	];
	for (const order of orders) {
		await tool.run("outline.move-up");
		expect(rows()).toEqual(order);
	}
	expectCursor(tool, 1, 0, { table: 1, row: 1, column: 1 });
});
