import { expect, test } from "vitest";
import {
	dialogSettings,
	find,
	makeDocument,
	makeLine,
	newDocument,
	numberAt,
	openFile,
	type Press,
	paragraphAt,
	paragraphsIn,
	place,
	random,
	runsBetween,
	saveDocx,
	selectText,
	textAt,
	textsIn,
} from "./support.ts";

const COMMANDS = ["insert.drop-cap", "format.drop-cap"];

const drop = (tool: Press, position: string) => tool.run("insert.drop-cap", { position });

test("press.drop-cap.dropped", async () => {
	const line = makeLine(random("press.drop-cap.dropped"));
	const { text } = line.paragraph(1);
	const tool = await openFile(line.file);
	await place(tool, 1, 2);
	await drop(tool, "dropped");
	const docx = await saveDocx(tool);
	expect(textsIn(docx)).toEqual([text.slice(0, 1), text.slice(1)]);
	expect(find(paragraphAt(docx, 1).xml, "w:pPr/w:framePr")?.attributes).toMatchObject({
		...{ "w:dropCap": "drop", "w:lines": "3", "w:wrap": "around" },
	});
	expect(textsIn(tool)).toEqual([text]);
	expect(paragraphAt(tool, 1).dropCap).toEqual({
		...{ text: text.slice(0, 1), position: "dropped", lines: 3 },
	});
});

test("press.drop-cap.options", async () => {
	const values = random("press.drop-cap.options");
	const [lines, distance] = [values.int(2, 6), values.int(3, 14)];
	const font = values.pick(["Merriweather", "Lato", "Playfair Display"]);
	const line = makeLine(values);
	const { text } = line.paragraph(1);
	const first = line.word(1, 1);
	const tool = await openFile(line.file);
	await selectText(tool, 1, first.text);
	await tool.run("format.drop-cap", { position: "In margin", font, lines, distance });
	const docx = await saveDocx(tool);
	expect(textsIn(docx)).toEqual([first.text, text.slice(first.end)]);
	const letters = paragraphAt(docx, 1);
	expect(letters.runs.map((run) => run.font)).toEqual(letters.runs.map(() => font));
	const frame = find(letters.xml, "w:pPr/w:framePr");
	expect(frame?.attributes["w:dropCap"]).toBe("margin");
	expect(numberAt(frame, "w:lines")).toBe(lines);
	expect(numberAt(frame, "w:hSpace")).toBe(distance * 20);
});

test("press.drop-cap.none", async () => {
	const line = makeLine(random("press.drop-cap.none"));
	const { text } = line.paragraph(1);
	const before = await openFile(line.file);
	await place(before, 1);
	await drop(before, "dropped");
	const tool = await openFile(await before.save());
	await place(tool, 1);
	await drop(tool, "none");
	const docx = await saveDocx(tool);
	expect(textsIn(docx)).toEqual([text]);
	const paragraph = paragraphAt(docx, 1);
	expect(paragraph.own).not.toContain("w:framePr");
	const looks = (start: number, end: number) =>
		runsBetween(paragraph, start, end).map(({ size, font }) => `${size} pt ${font}`);
	expect(new Set(looks(0, 1))).toEqual(new Set(looks(1, text.length)));
});

test("press.drop-cap.disabled", async () => {
	const report = makeDocument(random("press.drop-cap.disabled"));
	const cell = { table: 1, row: 1, column: 1 };
	const tool = await openFile(report.file);
	await place(tool, 1, 0, cell);
	expect(tool.state().disabled).toEqual(expect.arrayContaining(COMMANDS));
	await drop(tool, "dropped").catch(() => undefined);
	expect(textAt(tool, 1, cell)).toBe(report.table[0]?.[0]);
	expect(paragraphAt(tool, 1, cell).dropCap).toBeNull();
	const empty = await newDocument();
	expect(empty.state().disabled).toEqual(expect.arrayContaining(COMMANDS));
	await drop(empty, "dropped").catch(() => undefined);
	expect(paragraphsIn(empty).map((paragraph) => paragraph.dropCap)).toEqual([null]);
	expect(textsIn(empty)).toEqual([""]);
});

test("press.drop-cap.settings", async () => {
	const tool = await openFile(makeLine(random("press.drop-cap.settings")).file);
	await place(tool, 1);
	const opened = await dialogSettings(tool, "format.drop-cap");
	expect(opened).toMatchObject({ position: "None", font: "+Body", lines: 3, distance: 0 });
	// The other fields are disabled while None is chosen, so each is typed with a position.
	for (const change of [
		{ position: "In margin" },
		{ position: "Dropped", font: "Merriweather" },
		{ position: "Dropped", lines: 10 },
		{ position: "Dropped", distance: 6 },
	]) {
		expect(await dialogSettings(tool, "format.drop-cap", change)).toMatchObject(change);
	}
});
