import { expect, test } from "vitest";
import {
	dialogSettings,
	expectNear,
	find,
	findAll,
	makeDocument,
	numberAt,
	openFile,
	paragraphAt,
	place,
	problemAfter,
	random,
	saveDocx,
	TOLERANCE,
} from "./support.ts";
import { labelsOf, levelOf, numberingPart, numIdOf, openNumbered } from "./support-paragraph.ts";

test("press.list-values.restart", async () => {
	const { tool } = await openNumbered(random("press.list-values.restart"));
	await tool.run("list.restart");
	expect(labelsOf(tool, 7, 8, 9)).toEqual(["1.", "1.", "2."]);
	const docx = await saveDocx(tool);
	const numbers = findAll(docx.xml(numberingPart(docx)), "w:num");
	const [first, second] = [7, 8].map((number) =>
		numbers.find((each) => numberAt(each, "w:numId") === numIdOf(docx, number)),
	);
	expect(numIdOf(docx, 8)).not.toBe(numIdOf(docx, 7));
	expect(numIdOf(docx, 9)).toBe(numIdOf(docx, 8));
	const [one, other] = [first, second].map((each) =>
		numberAt(find(each, "w:abstractNumId"), "w:val"),
	);
	expect(one).toBeDefined();
	expect(other).toBe(one);
	const override = findAll(second, "w:lvlOverride").find((each) => numberAt(each, "w:ilvl") === 0);
	expect(numberAt(find(override, "w:startOverride"), "w:val")).toBe(1);
	await tool.run("list.continue");
	expect(labelsOf(tool, 7, 8, 9)).toEqual(["1.", "2.", "3."]);
});

test("press.list-values.set-value", async () => {
	const values = random("press.list-values.set-value");
	const value = values.int(5, 60);
	const { tool } = await openNumbered(values);
	const how = "Start new list";
	await tool.run("list.set-value", { how, value });
	const labels = ["1.", `${value}.`, `${value + 1}.`];
	expect(labelsOf(tool, 7, 8, 9)).toEqual(labels);
	const far = { how, value: values.int(32768, 60000) };
	expect(await problemAfter(tool, () => tool.run("list.set-value", far))).toBe(
		"Set value to must be between 0 and 32767.",
	);
	expect(labelsOf(tool, 7, 8, 9)).toEqual(labels);
});

test("press.list-values.continue", async () => {
	const values = random("press.list-values.continue");
	const value = values.int(6, 60);
	const { tool } = await openNumbered(values);
	await place(tool, 11);
	await tool.run("paragraph.numbering", { style: "1. 2. 3." });
	expect(labelsOf(tool, 11)).toEqual(["1."]);
	await tool.run("list.continue");
	expect(labelsOf(tool, 7, 8, 9, 11)).toEqual(["1.", "2.", "3.", "4."]);
	const settings = { how: "Continue from previous list", advance: true, value };
	await tool.run("list.set-value", settings);
	expect(labelsOf(tool, 7, 8, 9, 11)).toEqual(["1.", "2.", "3.", `${value}.`]);
});

test("press.list-values.indents", async () => {
	const values = random("press.list-values.indents");
	const [numberPosition, textIndent] = [values.int(0, 9), values.int(20, 60)];
	const hanging = textIndent - numberPosition;
	const tool = await openFile(makeDocument(values).file);
	await place(tool, 8);
	const settings = { numberPosition, textIndent, followNumberWith: "Space" };
	await tool.run("list.adjust-indents", settings);
	const docx = await saveDocx(tool);
	for (const number of [7, 8, 9]) {
		const { left, firstLine } = paragraphAt(tool, number).indent;
		expectNear(left, textIndent, TOLERANCE.length, `the left indent of item ${number}`);
		expectNear(firstLine, -hanging, TOLERANCE.length, `the first line of item ${number}`);
		expect(paragraphAt(docx, number).own).not.toContain("w:ind");
	}
	const level = levelOf(docx, 8);
	expect(level).toMatchObject({ left: textIndent, hanging });
	expect(find(level.xml, "w:suff")?.attributes["w:val"]).toBe("space");
});

test("press.list-values.disabled", async () => {
	const tool = await openFile(makeDocument(random("press.list-values.disabled")).file);
	const numbersOnly = ["list.restart", "list.continue", "list.set-value"];
	const restart = () => tool.run("list.restart").catch(() => undefined);
	const labels = () => labelsOf(tool, 3, 7, 8, 9);
	await place(tool, 3);
	expect(tool.state().disabled).toEqual(
		expect.arrayContaining([...numbersOnly, "list.adjust-indents"]),
	);
	await restart();
	expect(labels()).toEqual([null, "•", "•", "•"]);
	await place(tool, 7);
	expect(tool.state().disabled).toEqual(expect.arrayContaining(numbersOnly));
	expect(tool.state().disabled).not.toContain("list.adjust-indents");
	await restart();
	expect(labels()).toEqual([null, "•", "•", "•"]);
});

test("press.list-values.settings", async () => {
	const { tool } = await openNumbered(random("press.list-values.settings"));
	const value = "list.set-value";
	expect(await dialogSettings(tool, value)).toMatchObject({
		...{ how: "Start new list", advance: false, value: 2 },
	});
	// Advance value can only be checked together with Continue from previous list.
	const continued = { how: "Continue from previous list", advance: true };
	for (const change of [{ value: 7 }, { how: continued.how }, continued]) {
		expect(await dialogSettings(tool, value, change)).toMatchObject(change);
	}
	const indents = "list.adjust-indents";
	const opened = await dialogSettings(tool, indents);
	expect(opened.followNumberWith).toBe("Tab character");
	expectNear(Number(opened.numberPosition), 18, TOLERANCE.length, "Number position");
	expectNear(Number(opened.textIndent), 36, TOLERANCE.length, "Text indent");
	for (const change of [{ numberPosition: 0 }, { textIndent: 48 }, { followNumberWith: "Space" }]) {
		expect(await dialogSettings(tool, indents, change)).toMatchObject(change);
	}
});
