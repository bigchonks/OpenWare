import { expect, test } from "vitest";
import {
	expectNear,
	find,
	makeLine,
	makeShapes,
	numberAt,
	openFile,
	type Press,
	paragraphAt,
	place,
	problemAfter,
	random,
	saveDocx,
	selectObjects,
	TOLERANCE,
	textAt,
} from "./support.ts";

const COMMANDS = [
	"increase-indent",
	"decrease-indent",
	"hanging-indent",
	"reduce-hanging-indent",
	"drag-indent",
].map((name) => `paragraph.${name}`);

/** Expects the indents given of paragraph 1. */
function expectIndent(
	tool: Press,
	expected: { readonly left?: number; readonly right?: number; readonly firstLine?: number },
): void {
	const { indent } = paragraphAt(tool, 1);
	for (const side of ["left", "right", "firstLine"] as const) {
		const points = expected[side];
		if (points !== undefined) expectNear(indent[side], points, TOLERANCE.length, `indent.${side}`);
	}
}

const drag = (tool: Press, marker: string, position: number) =>
	tool.run("paragraph.drag-indent", { marker, position });

test("press.indents.increase", async () => {
	const tool = await openFile(makeLine(random("press.indents.increase")).file);
	await place(tool, 1);
	await tool.run("paragraph.increase-indent");
	expectIndent(tool, { left: 36, firstLine: 0 });
	const saved = find(paragraphAt(await saveDocx(tool), 1).xml, "w:pPr/w:ind");
	expect(numberAt(saved, "w:left") ?? numberAt(saved, "w:start")).toBe(720);
});

test("press.indents.next-stop", async () => {
	const values = random("press.indents.next-stop");
	const tool = await openFile(makeLine(values).file);
	await place(tool, 1);
	await drag(tool, "left", values.int(5, 30));
	for (const [command, left] of [
		["increase", 36],
		["increase", 72],
		["decrease", 36],
		["decrease", 0],
		["decrease", 0],
	] as const) {
		await tool.run(`paragraph.${command}-indent`).catch(() => undefined);
		expectIndent(tool, { left });
	}
});

test("press.indents.hanging", async () => {
	const tool = await openFile(makeLine(random("press.indents.hanging")).file);
	await place(tool, 1);
	await tool.run("paragraph.hanging-indent");
	await tool.run("paragraph.hanging-indent");
	const saved = find(paragraphAt(await saveDocx(tool), 1).xml, "w:pPr/w:ind");
	expect(numberAt(saved, "w:left") ?? numberAt(saved, "w:start")).toBe(1440);
	expect(numberAt(saved, "w:hanging")).toBe(1440);
	await tool.run("paragraph.reduce-hanging-indent");
	expectIndent(tool, { left: 36, firstLine: -36 });
});

test("press.indents.tab-key", async () => {
	const line = makeLine(random("press.indents.tab-key"));
	const tool = await openFile(line.file);
	await place(tool, 1);
	await tool.run("text.type", { text: "\t" });
	expectIndent(tool, { left: 0, firstLine: 36 });
	await tool.run("text.type", { text: "\t" });
	expectIndent(tool, { left: 36 });
	expect(textAt(tool, 1)).toBe(line.paragraph(1).text);
	for (const left of [36, 0, 0]) {
		await tool.run("text.delete", { what: "character-before" }).catch(() => undefined);
		expectIndent(tool, { left, firstLine: 0 });
	}
	expect(textAt(tool, 1)).toBe(line.paragraph(1).text);
});

test("press.indents.ruler", async () => {
	const values = random("press.indents.ruler");
	const [first, hanging] = [values.int(6, 30), values.int(40, 80)];
	const [right, left] = [values.int(10, 60), values.int(90, 140)];
	const tool = await openFile(makeLine(values).file);
	await place(tool, 1);
	await drag(tool, "first-line", first);
	await drag(tool, "hanging", hanging);
	await drag(tool, "right", right);
	expectIndent(tool, { left: hanging, firstLine: first - hanging, right });
	await drag(tool, "left", left);
	expectIndent(tool, { left, firstLine: first - hanging, right });
});

test("press.indents.disabled", async () => {
	const values = random("press.indents.disabled");
	const tool = await openFile(makeShapes(values).file);
	const none = { left: 0, right: 0, firstLine: 0 };
	await selectObjects(tool, "Rectangle 1");
	expect(tool.state().disabled).toEqual(expect.arrayContaining(COMMANDS));
	await tool.run("paragraph.increase-indent").catch(() => undefined);
	expectIndent(tool, none);
	await place(tool, 1);
	const marker = values.pick(["first-line", "hanging", "left", "right"]);
	expect(await problemAfter(tool, () => drag(tool, marker, values.int(1585, 5000)))).toBe(
		"The indent must be between -1584 and 1584 pt.",
	);
	expectIndent(tool, none);
});
