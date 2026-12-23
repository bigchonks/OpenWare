import { expect, test } from "vitest";
import {
	expectFrame,
	HARBOR,
	makeDocument,
	makeLine,
	makeShapes,
	objectNamed,
	openFile,
	openFixture,
	paragraphAt,
	place,
	random,
	runsBetween,
	saveDocx,
	select,
	selectObjects,
	shapes,
	textAt,
	writeDocx,
} from "./support.ts";
import { formatted, runDisabled, selectWord, variant, wordsWhere } from "./support-text.ts";

test("press.format-painter.once", async () => {
	const values = random("press.format-painter.once");
	const line = makeLine(values);
	const { text } = line.paragraph(1);
	const [source, target, other] = [line.word(1, 2), line.word(1, 4), line.word(1, 6)];
	const look = { bold: true, size: values.int(14, 40), colour: "#FF0000" };
	const file = variant(line, { 1: { text: formatted(text, { on: source, as: look }) } });
	const tool = await openFile(file);
	await selectWord(tool, source);
	await tool.run("format.painter");
	await selectWord(tool, target);
	expect(tool.state().painter).toBe("off");
	await selectWord(tool, other);
	const painted = wordsWhere(
		paragraphAt(tool, 1),
		(run) => run.bold && run.size === look.size && run.colour.hex === look.colour,
	);
	expect(painted).toEqual([source.text, target.text]);
	expect(wordsWhere(paragraphAt(tool, 1), (run) => run.bold || run.size !== 12)).toEqual(painted);
	expect(textAt(tool, 1)).toBe(text);
});

test("press.format-painter.locked", async () => {
	const values = random("press.format-painter.locked");
	const line = makeLine(values);
	const [source, first, second, other] = [2, 3, 4, 6].map((at) => line.word(1, at));
	if (!source || !first || !second || !other) throw new Error("The line is too short");
	const text = formatted(line.paragraph(1).text, { on: source, as: { bold: true } });
	const tool = await openFile(variant(line, { 1: { text } }));
	await selectWord(tool, source);
	await tool.run("format.painter-locked");
	await selectWord(tool, first);
	await place(tool, 1, second.start + values.int(1, 5));
	expect(tool.state().painter).toBe("locked");
	await tool.run("select.none");
	expect(tool.state().painter).toBe("off");
	await selectWord(tool, other);
	expect(wordsWhere(paragraphAt(tool, 1), (run) => run.bold)).toEqual([
		source.text,
		first.text,
		second.text,
	]);
});

test("press.format-painter.paragraph", async () => {
	const report = makeDocument(random("press.format-painter.paragraph"));
	const [title, tenth] = [report.paragraph(1).text, report.paragraph(10).text];
	const tool = await openFile(variant(report, { 1: { align: "centre" } }));
	await select(tool, { paragraph: 1, start: 0, end: title.length });
	await tool.run("format.copy-formatting");
	await select(tool, { paragraph: 10, start: 0, end: tenth.length });
	await tool.run("format.paste-formatting");
	expect(paragraphAt(tool, 10)).toMatchObject({ style: "Title", align: "centre" });
	expect(textAt(tool, 10)).toBe(tenth);
});

test("press.format-painter.characters", async () => {
	const values = random("press.format-painter.characters");
	const report = makeDocument(values);
	const target = report.word(3, values.int(2, 8));
	const tool = await openFile(variant(report, {}, { theme: HARBOR }));
	await selectWord(tool, report.word(1, 1), 1);
	await tool.run("format.copy-formatting");
	await selectWord(tool, target, 3);
	await tool.run("format.paste-formatting");
	const paragraph = paragraphAt(tool, 3);
	expect(paragraph.style).toBe("Normal");
	for (const run of runsBetween(paragraph, target.start, target.end)) {
		expect(run).toMatchObject({ size: 28, font: HARBOR.heading });
	}
	expect(wordsWhere(paragraph, (run) => run.size !== 12)).toEqual([target.text]);
});

test("press.format-painter.objects", async () => {
	const values = random("press.format-painter.objects");
	const made = makeShapes(values);
	const accent = values.int(2, 6);
	const [rectangle, , note] = made.objects;
	const oval = made.objects[1];
	if (!rectangle || !oval || !note) throw new Error("The shapes are missing");
	const objects = [rectangle, { ...oval, fill: `accent${accent}` }, note];
	const bytes = writeDocx(shapes(made.paragraph(1).text, objects));
	const tool = await openFile({ name: made.file.name, bytes });
	await selectObjects(tool, "Oval 2");
	await tool.run("format.painter");
	await selectObjects(tool, "Rectangle 1");
	const painted = objectNamed(tool, "Rectangle 1");
	expect(painted.fill).toMatchObject({ kind: "solid", colour: { theme: `Accent ${accent}` } });
	const { left, top, width, height } = rectangle;
	expectFrame(painted, { left: left ?? null, top: top ?? null, width, height });
	expect(objectNamed(await saveDocx(tool), "Rectangle 1").geometry).toBe("rect");
});

test("press.format-painter.disabled", async () => {
	const tool = await openFixture("chart.docx");
	await selectObjects(tool, "Chart 1");
	const { body, objects, disabled } = tool.state();
	expect(disabled).toEqual(
		expect.arrayContaining([
			"format.painter",
			"format.painter-locked",
			"format.copy-formatting",
			"format.paste-formatting",
		]),
	);
	await runDisabled(tool, "format.painter");
	await runDisabled(tool, "format.paste-formatting");
	expect(tool.state()).toMatchObject({ painter: "off", undo: [] });
	expect(tool.state().body).toEqual(body);
	expect(tool.state().objects).toEqual(objects);
});
