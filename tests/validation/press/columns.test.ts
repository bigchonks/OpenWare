import { expect, test } from "vitest";
import {
	dialogSettings,
	expectNear,
	expectSettings,
	find,
	findAll,
	makeDocument,
	makeLine,
	numberAt,
	openFile,
	openFixture,
	type Press,
	place,
	problemAfter,
	random,
	saveDocx,
	select,
	TOLERANCE,
	textsIn,
} from "./support.ts";
import { savedSection, sectionAt, switchAt } from "./support-pages.ts";

/** Expects a section's columns, each [width, the space after it] in points. */
function expectColumns(
	tool: Press,
	section: number,
	expected: readonly (readonly [number, number])[],
): void {
	const { columns } = sectionAt(tool, section);
	expect(columns, `the columns of section ${section}`).toHaveLength(expected.length);
	for (const [index, [width, spacing]] of expected.entries()) {
		const name = `column ${index + 1} of section ${section}`;
		expectNear(columns[index]?.width, width, TOLERANCE.length, `${name}, width`);
		expectNear(columns[index]?.spacing, spacing, TOLERANCE.length, `${name}, spacing`);
	}
}

test("press.columns.two", async () => {
	const values = random("press.columns.two");
	const line = makeLine(values);
	const tool = await openFile(line.file);
	await place(tool, 1, values.int(1, 20));
	await tool.run("layout.columns", { preset: "Two" });
	expect(tool.state().document.sections).toHaveLength(1);
	expectColumns(tool, 1, [
		[207.95, 35.4],
		[207.95, 0],
	]);
	const columns = find(savedSection(await saveDocx(tool), 1).xml, "w:cols");
	expect(numberAt(columns, "w:num")).toBe(2);
	expect(numberAt(columns, "w:space")).toBe(708);
});

test("press.columns.left", async () => {
	const report = makeDocument(random("press.columns.left"));
	const tool = await openFile(report.file);
	await place(tool, 3);
	await tool.run("layout.columns", { preset: "Left" });
	expectColumns(tool, 1, [
		[126.8, 35.4],
		[289.1, 0],
	]);
	const columns = find(savedSection(await saveDocx(tool), 1).xml, "w:cols");
	expect(switchAt(columns?.attributes["w:equalWidth"])).toBe(false);
	expect(findAll(columns, "w:col")).toHaveLength(2);
	await tool.run("layout.columns", { preset: "One" });
	expectColumns(tool, 1, [[451.3, 0]]);
});

test("press.columns.selected-text", async () => {
	const report = makeDocument(random("press.columns.selected-text"));
	const tool = await openFile(report.file);
	await select(tool, { paragraph: 4, start: 0, to: 6, end: 0 });
	await tool.run("layout.columns", { preset: "Two" });
	const { sections } = tool.state().document;
	expect(sections.map(({ first, last }) => [first, last])).toEqual([
		[1, 3],
		[4, 5],
		[6, 11],
	]);
	expect(sections.map((section) => section.columns.length)).toEqual([1, 2, 1]);
	expect(tool.state().pages).toHaveLength(1);
	expect(textsIn(tool)).toEqual(report.paragraphs.map((paragraph) => paragraph.text));
	const saved = await saveDocx(tool);
	expect(saved.sections.map((section) => section.columns)).toEqual([1, 2, 1]);
	expect(saved.sections.slice(1).map((section) => section.type)).toEqual([
		"continuous",
		"continuous",
	]);
});

test("press.columns.custom", async () => {
	const values = random("press.columns.custom");
	const [first, second, spacing] = [values.int(80, 150), values.int(80, 150), values.int(10, 40)];
	const third = 451.3 - first - second - 2 * spacing;
	const tool = await openFile(makeLine(values).file);
	await tool.run("layout.custom-columns", {
		...{ count: 3, equalWidth: false, lineBetween: true },
		columns: [{ width: first, spacing }, { width: second, spacing }, { width: third }],
	});
	const columns = find(savedSection(await saveDocx(tool), 1).xml, "w:cols");
	expect(numberAt(columns, "w:num")).toBe(3);
	expect(switchAt(columns?.attributes["w:sep"])).toBe(true);
	expect(switchAt(columns?.attributes["w:equalWidth"])).toBe(false);
	const written = findAll(columns, "w:col");
	expect(written).toHaveLength(3);
	for (const [index, width] of [first, second, third].entries()) {
		expectNear(numberAt(written[index], "w:w"), width * 20, 2, `column ${index + 1}'s width`);
	}
	for (const column of written.slice(0, 2)) {
		expectNear(numberAt(column, "w:space"), spacing * 20, 2, "the space after a column");
	}
});

test("press.columns.too-narrow", async () => {
	const values = random("press.columns.too-narrow");
	const tool = await openFile(makeLine(values).file);
	const count = values.int(12, 20);
	expect(await problemAfter(tool, () => tool.run("layout.custom-columns", { count }))).toBe(
		"The columns are too narrow. Use fewer columns or less spacing.",
	);
	expectColumns(tool, 1, [[451.3, 0]]);
});

test("press.columns.settings", async () => {
	const tool = await openFixture("report.docx");
	await place(tool, 3);
	await expectSettings(tool, "press.columns");
	await tool.run("layout.columns", { preset: "Two" });
	expect((await dialogSettings(tool, "layout.custom-columns")).count).toBe(2);
});
