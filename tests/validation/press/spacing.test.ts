import { expect, test } from "vitest";
import {
	expectNear,
	find,
	makeDocument,
	makeLine,
	makeShapes,
	numberAt,
	openFile,
	type Press,
	paragraphAt,
	place,
	random,
	type Source,
	saveDocx,
	select,
	selectObjects,
	TOLERANCE,
} from "./support.ts";

function expectLines(source: Source, number: number, lines: number): void {
	const { line } = paragraphAt(source, number).spacing;
	expect(line.rule, `the line spacing of paragraph ${number}`).toBe("multiple");
	expectNear(line.value, lines, TOLERANCE.lines, `the lines of paragraph ${number}`);
}

function expectSpace(tool: Press, number: number, side: "before" | "after", points: number) {
	const { spacing } = paragraphAt(tool, number);
	expectNear(spacing[side], points, TOLERANCE.length, `the space ${side} paragraph ${number}`);
}

test("press.spacing.double", async () => {
	const tool = await openFile(makeLine(random("press.spacing.double")).file);
	await place(tool, 1);
	for (const lines of [1.15, 2.5, 3, 2]) {
		await tool.run("paragraph.line-spacing", { lines });
		expectLines(tool, 1, lines);
	}
	expectSpace(tool, 1, "after", 8);
	const saved = find(paragraphAt(await saveDocx(tool), 1).xml, "w:pPr/w:spacing");
	expect(numberAt(saved, "w:line")).toBe(480);
	expect(saved?.attributes["w:lineRule"] ?? "auto").toBe("auto");
});

test("press.spacing.keys", async () => {
	const tool = await openFile(makeDocument(random("press.spacing.keys")).file);
	await select(tool, { paragraph: 3, start: 0, to: 5 });
	await tool.run("paragraph.line-spacing", { lines: 1 });
	for (const number of [3, 4, 5]) expectLines(tool, number, 1);
	await tool.run("paragraph.line-spacing", { lines: 1.5 });
	const saved = await saveDocx(tool);
	for (const number of [3, 4, 5]) {
		expectLines(tool, number, 1.5);
		const spacing = find(paragraphAt(saved, number).xml, "w:pPr/w:spacing");
		expect(numberAt(spacing, "w:line")).toBe(360);
	}
	expectLines(tool, 10, 1.16);
});

test("press.spacing.before-after", async () => {
	const tool = await openFile(makeLine(random("press.spacing.before-after")).file);
	await place(tool, 1);
	await tool.run("paragraph.space-before", { on: true });
	await tool.run("paragraph.space-after", { on: false });
	expectSpace(tool, 1, "before", 12);
	expectSpace(tool, 1, "after", 0);
	const saved = find(paragraphAt(await saveDocx(tool), 1).xml, "w:pPr/w:spacing");
	expect(numberAt(saved, "w:before")).toBe(240);
	expect(numberAt(saved, "w:after")).toBe(0);
});

test("press.spacing.mixed", async () => {
	const tool = await openFile(makeDocument(random("press.spacing.mixed")).file);
	expectSpace(tool, 2, "before", 18);
	expectSpace(tool, 3, "before", 0);
	await select(tool, { paragraph: 2, start: 0, to: 3 });
	await tool.run("paragraph.space-before");
	for (const number of [2, 3]) expectSpace(tool, number, "before", 12);
	await tool.run("paragraph.space-before");
	for (const number of [2, 3]) expectSpace(tool, number, "before", 0);
});

test("press.spacing.disabled", async () => {
	const tool = await openFile(makeShapes(random("press.spacing.disabled")).file);
	await selectObjects(tool, "Oval 2");
	expect(tool.state().disabled).toEqual(
		expect.arrayContaining([
			"paragraph.line-spacing",
			"paragraph.space-before",
			"paragraph.space-after",
		]),
	);
	await tool.run("paragraph.line-spacing", { lines: 2 }).catch(() => undefined);
	expectLines(tool, 1, 1.16);
});
