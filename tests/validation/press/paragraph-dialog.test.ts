import { expect, test } from "vitest";
import {
	dialogSettings,
	expectNear,
	find,
	firstOnPage,
	makeDocument,
	makeLine,
	numberAt,
	openFile,
	paragraphAt,
	place,
	problemAfter,
	random,
	runsBetween,
	saveDocx,
	styleNamed,
	TOLERANCE,
	word,
	writeDocx,
} from "./support.ts";
import { lookOf, turnedOn } from "./support-paragraph.ts";

test("press.paragraph-dialog.indents", async () => {
	const values = random("press.paragraph-dialog.indents");
	const [left, right, by] = [values.int(20, 60), values.int(5, 40), values.int(6, 20)];
	const [before, after, at] = [values.int(9, 24), values.int(1, 7), values.int(20, 40)];
	const tool = await openFile(makeDocument(values).file);
	const looks = () => [2, 3, 4].map((number) => lookOf(tool, number));
	const old = looks();
	await place(tool, 3);
	const lines = { lineSpacing: "Exactly", at };
	const settings = { left, right, special: "Hanging", by, before, after, ...lines };
	await tool.run("format.paragraph", settings);
	const { xml } = paragraphAt(await saveDocx(tool), 3);
	const [indent, spacing] = [find(xml, "w:pPr/w:ind"), find(xml, "w:pPr/w:spacing")];
	expect(numberAt(indent, "w:left") ?? numberAt(indent, "w:start")).toBe(left * 20);
	expect(numberAt(indent, "w:right") ?? numberAt(indent, "w:end")).toBe(right * 20);
	expect(numberAt(indent, "w:hanging")).toBe(by * 20);
	expect(numberAt(spacing, "w:before")).toBe(before * 20);
	expect(numberAt(spacing, "w:after")).toBe(after * 20);
	expect(numberAt(spacing, "w:line")).toBe(at * 20);
	expect(spacing?.attributes["w:lineRule"]).toBe("exact");
	const [above, changed, below] = looks();
	expect([above, below]).toEqual([old[0], old[2]]);
	expect(changed?.spacing.line.rule).toBe("exactly");
	await tool.run("edit.undo");
	expect(looks()).toEqual(old);
});

test("press.paragraph-dialog.breaks", async () => {
	const report = makeDocument(random("press.paragraph-dialog.breaks"));
	const tool = await openFile(report.file);
	expect(tool.state().pages).toHaveLength(1);
	await place(tool, 6);
	const settings = { pageBreakBefore: true, keepLinesTogether: true, widowControl: false };
	await tool.run("format.paragraph", settings);
	expect(tool.state().pages).toHaveLength(2);
	expect(firstOnPage(tool, 2)).toBe(6);
	expect(tool.state().pages[1]?.text.split("\n")[0]).toBe(report.paragraph(6).text);
	const saved = paragraphAt(await saveDocx(tool), 6);
	expect(turnedOn(saved, "w:pageBreakBefore")).toBe(true);
	expect(turnedOn(saved, "w:keepLines")).toBe(true);
	expect(saved.properties["w:widowControl"]).toBeDefined();
	expect(turnedOn(saved, "w:widowControl")).toBe(false);
});

test("press.paragraph-dialog.outline", async () => {
	const values = random("press.paragraph-dialog.outline");
	const level = values.int(2, 9);
	const tool = await openFile(makeDocument(values).file);
	expect(paragraphAt(tool, 10).outlineLevel).toBeNull();
	await place(tool, 10);
	await tool.run("format.paragraph", {
		outlineLevel: `Level ${level}`,
		noSpaceSameStyle: true,
		mirrorIndents: true,
		suppressLineNumbers: true,
		dontHyphenate: true,
	});
	expect(paragraphAt(tool, 10)).toMatchObject({ style: "Normal", outlineLevel: level });
	const saved = paragraphAt(await saveDocx(tool), 10);
	expect(numberAt(saved.properties["w:outlineLvl"], "w:val")).toBe(level - 1);
	for (const name of [
		"w:contextualSpacing",
		"w:mirrorIndents",
		"w:suppressLineNumbers",
		"w:suppressAutoHyphens",
	]) {
		expect(turnedOn(saved, name), name).toBe(true);
	}
});

test("press.paragraph-dialog.reset", async () => {
	const values = random("press.paragraph-dialog.reset");
	const [first, bold, last] = [word(values), word(values), word(values)];
	const text = [`${first} `, { text: bold, bold: true }, ` ${last}.`];
	const look = { align: "centre", indent: { left: 36 }, spacing: { line: 2 } } as const;
	const file = { name: "reset.docx", bytes: writeDocx({ blocks: [{ text, ...look }] }) };
	const tool = await openFile(file);
	await place(tool, 1);
	await tool.run("paragraph.reset");
	const paragraph = paragraphAt(tool, 1);
	expect(paragraph.align).toBe("left");
	expectNear(paragraph.indent.left, 0, TOLERANCE.length, "the left indent");
	expect(paragraph.spacing.line.rule).toBe("multiple");
	expectNear(paragraph.spacing.line.value, 1.16, TOLERANCE.lines, "the line spacing");
	const saved = paragraphAt(await saveDocx(tool), 1);
	for (const name of ["w:jc", "w:ind", "w:spacing"]) expect(saved.own).not.toContain(name);
	const start = first.length + 1;
	for (const source of [paragraph, saved]) {
		const chosen = runsBetween<{ readonly text: string; readonly bold: boolean }>(
			source,
			start,
			start + bold.length,
		);
		expect(chosen.map((run) => run.text).join("")).toBe(bold);
		expect(chosen.every((run) => run.bold)).toBe(true);
	}
});

test("press.paragraph-dialog.limits", async () => {
	const values = random("press.paragraph-dialog.limits");
	const tool = await openFile(makeLine(values).file);
	const old = lookOf(tool, 1);
	await place(tool, 1);
	const before = values.int(1585, 4000);
	expect(await problemAfter(tool, () => tool.run("format.paragraph", { before }))).toBe(
		"Before must be between 0 and 1584 pt.",
	);
	const lines = { lineSpacing: "Multiple", at: values.int(133, 400) };
	expect(await problemAfter(tool, () => tool.run("format.paragraph", lines))).toBe(
		"At must be between 0.06 and 132 lines.",
	);
	expect(lookOf(tool, 1)).toEqual(old);
});

test("press.paragraph-dialog.settings", async () => {
	const values = random("press.paragraph-dialog.settings");
	const after = values.int(12, 40);
	const tool = await openFile(makeLine(values).file);
	await place(tool, 1);
	const opened = await dialogSettings(tool, "format.paragraph");
	expect(opened).toMatchObject({
		...{ alignment: "Left", outlineLevel: "Body Text", left: 0, right: 0, special: "(none)" },
		...{ before: 0, after: 8, lineSpacing: "Multiple", widowControl: true },
	});
	expectNear(Number(opened.at), 1.16, TOLERANCE.lines, "At");
	const changes = { alignment: "Justified", keepWithNext: true, before: 6, after };
	expect(await dialogSettings(tool, "format.paragraph", changes)).toMatchObject(changes);
	const space = () => paragraphAt(tool, 1).spacing.after;
	expectNear(space(), 8, TOLERANCE.length, "the space after, nothing applied");
	await expect(tool.run("format.paragraph-default", { settings: { after } })).rejects.toThrow(
		"Do you want to set the default paragraph settings for:",
	);
	expectNear(space(), 8, TOLERANCE.length, "the space after without an answer");
	await tool.run("format.paragraph-default", { settings: { after }, scope: "document" });
	expectNear(space(), after, TOLERANCE.length, "the space after");
	const normal = styleNamed(await saveDocx(tool), "Normal");
	expectNear(normal.spacing.after, after, TOLERANCE.length, "Normal's space after");
});
