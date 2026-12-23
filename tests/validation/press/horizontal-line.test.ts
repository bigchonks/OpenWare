import { expect, test } from "vitest";
import type { Random } from "../../harness/seed.ts";
import {
	dialogSettings,
	expectNear,
	makeDocument,
	makeLine,
	objectNamed,
	objectNames,
	openFile,
	type Press,
	place,
	placeAtEnd,
	problemAfter,
	random,
	saveDocx,
	selectObjects,
	selectText,
	TOLERANCE,
	textAt,
	textsIn,
} from "./support.ts";
import { horizontalLines } from "./support-paragraph.ts";

const NAME = "Horizontal Line 1";
const FORMAT = "format.horizontal-line";

/** A made line of text with a horizontal line inserted at its end and selected. */
async function openWithLine(
	values: Random,
): Promise<{ readonly tool: Press; readonly first: string }> {
	const line = makeLine(values);
	const tool = await openFile(line.file);
	await placeAtEnd(tool, 1);
	await tool.run("insert.horizontal-line");
	await selectObjects(tool, NAME);
	return { tool, first: line.word(1, 1).text };
}

test("press.horizontal-line.insert", async () => {
	const report = makeDocument(random("press.horizontal-line.insert"));
	const old = report.paragraphs.map((paragraph) => paragraph.text);
	const tool = await openFile(report.file);
	await place(tool, 4);
	await tool.run("insert.horizontal-line");
	expect(textsIn(tool)).toEqual([...old.slice(0, 3), "\uFFFC", ...old.slice(3)]);
	expect(objectNames(tool)).toEqual([NAME]);
	expect(objectNamed(tool, NAME)).toMatchObject({
		...{ kind: "horizontal-line", anchor: { in: null, paragraph: 4, offset: 0 } },
	});
	const docx = await saveDocx(tool);
	expect(textAt(docx, 4)).toBe("\uFFFC");
	const lines = horizontalLines(docx);
	expect(lines).toHaveLength(1);
	expectNear(lines[0]?.height, 1.5, TOLERANCE.length, "the line's height");
	expect([null, 1000]).toContain(lines[0]?.percent);
});

test("press.horizontal-line.format", async () => {
	const values = random("press.horizontal-line.format");
	const [width, height] = [values.int(20, 90), values.int(2, 8)];
	const colour = `#${values.int(0x100000, 0xffffff).toString(16).toUpperCase()}`;
	const { tool } = await openWithLine(values);
	await tool.run(FORMAT, { width, measureIn: "Percent", height, colour, alignment: "Left" });
	const [line] = horizontalLines(await saveDocx(tool));
	expect(line).toMatchObject({ percent: width * 10, align: "left", colour });
	expectNear(line?.height, height, TOLERANCE.length, "the line's height");
});

test("press.horizontal-line.problems", async () => {
	const values = random("press.horizontal-line.problems");
	const { tool, first } = await openWithLine(values);
	const settings = { width: values.int(101, 900), measureIn: "Percent" };
	expect(await problemAfter(tool, () => tool.run(FORMAT, settings))).toBe(
		"Width must be between 1 and 100 percent.",
	);
	expect([null, 1000]).toContain(horizontalLines(await saveDocx(tool))[0]?.percent);
	await selectObjects(tool, NAME);
	expect(tool.state().disabled).not.toContain(FORMAT);
	await selectText(tool, 1, first);
	expect(tool.state().disabled).toContain(FORMAT);
});

test("press.horizontal-line.settings", async () => {
	const { tool } = await openWithLine(random("press.horizontal-line.settings"));
	expect(await dialogSettings(tool, FORMAT)).toMatchObject({
		...{ width: 100, measureIn: "Percent", height: 1.5 },
		...{ colour: "#A0A0A0", alignment: "Centre" },
	});
	// The spec's largest width, 1584, is for points alone, so a width goes with its unit here.
	for (const change of [
		{ width: 50, measureIn: "Percent" },
		{ width: 200, measureIn: "Points" },
		{ height: 3 },
		{ colour: "#FF0000" },
		{ alignment: "Left" },
	]) {
		expect(await dialogSettings(tool, FORMAT, change)).toMatchObject(change);
	}
});
