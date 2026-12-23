import { expect, test } from "vitest";
import {
	dialogSettings,
	expectNear,
	expectSettings,
	find,
	HARBOR,
	makeDocument,
	newDocument,
	numberAt,
	openFile,
	openFixture,
	type Press,
	paragraphAt,
	problemAfter,
	random,
	runsBetween,
	saveDocx,
	styleNamed,
	TOLERANCE,
	textsIn,
	word,
	writeDocx,
} from "./support.ts";
import { defaultsOf, isShaded, ownFormatting, sizesAt, withParagraphs } from "./support-styles.ts";

/** Expects a paragraph's space after in points and its line spacing in lines. */
function expectSpacing(tool: Press, number: number, after: number, lines: number): void {
	const { spacing } = paragraphAt(tool, number);
	expectNear(spacing.after, after, TOLERANCE.length, `paragraph ${number}'s space after`);
	expect(spacing.line.rule).toBe("multiple");
	expectNear(spacing.line.value, lines, TOLERANCE.lines, `paragraph ${number}'s line spacing`);
}

test("press.style-sets.apply", async () => {
	const report = makeDocument(random("press.style-sets.apply"));
	const tool = await openFile(report.file);
	await tool.run("design.style-set", { set: "Ledger" });
	for (const run of paragraphAt(tool, 2).runs) {
		expect(run).toMatchObject({ size: 16, bold: true, colour: { theme: "Accent 1" } });
	}
	expect(sizesAt(tool, 3)).toEqual([11]);
	expectSpacing(tool, 3, 6, 1.1);
	expect(tool.state().document.theme.name).toBe("Openware");
	const docx = await saveDocx(tool);
	expect(defaultsOf(docx)).toEqual({ size: 22, after: 120, line: 264, rule: "auto" });
	const below = find(paragraphAt(docx, 2).properties["w:pBdr"], "w:bottom");
	expect(numberAt(below, "w:sz")).toBe(6);
});

test("press.style-sets.own-formatting", async () => {
	const values = random("press.style-sets.own-formatting");
	const report = makeDocument(values);
	const { text } = report.paragraph(3);
	const own = report.word(3, values.int(2, 8));
	const size = values.int(18, 26);
	const runs = [text.slice(0, own.start), { text: own.text, size }, text.slice(own.end)];
	const tool = await openFile(
		withParagraphs(report, { 3: { text: runs, spacing: { line: 1.5 } } }),
	);
	await tool.run("design.style-set", { set: "Memo" });
	const sizes = (start: number, end: number) => [
		...new Set(runsBetween(paragraphAt(tool, 3), start, end).map((run) => run.size)),
	];
	expect(sizes(own.start, own.end)).toEqual([size]);
	expect(sizes(0, own.start)).toEqual([10]);
	expect(sizes(own.end, text.length)).toEqual([10]);
	expectSpacing(tool, 3, 4, 1.5);
	expectSpacing(tool, 10, 4, 1);
	for (const run of paragraphAt(tool, 2).runs) expect(run).toMatchObject({ size: 13, bold: true });
	expectNear(paragraphAt(tool, 2).spacing.before, 10, TOLERANCE.length, "the space before");
});

test("press.style-sets.double", async () => {
	const tool = await newDocument();
	await tool.run("design.paragraph-spacing", { preset: "double" });
	const docx = await saveDocx(tool);
	expect(defaultsOf(docx)).toMatchObject({ after: 160, line: 480, rule: "auto" });
	expect(ownFormatting(paragraphAt(docx, 1).own)).not.toContain("w:spacing");
	expectSpacing(tool, 1, 8, 2);
	await tool.run("design.paragraph-spacing", { preset: "default" });
	expectSpacing(tool, 1, 8, 1.16);
});

test("press.style-sets.custom", async () => {
	const values = random("press.style-sets.custom");
	const report = makeDocument(values);
	const [name, typed] = [word(values), word(values)];
	const tool = await openFile(report.file);
	await tool.run("design.style-set", { set: "Ledger" });
	await tool.run("design.paragraph-spacing", { preset: "compact" });
	await tool.run("design.save-style-set", { name });
	await tool.run("file.new", { unsaved: "discard" });
	await tool.run("text.type", { text: typed });
	expect(sizesAt(tool, 1)).toEqual([12]);
	await tool.run("design.style-set", { set: name });
	expect(sizesAt(tool, 1)).toEqual([11]);
	expectSpacing(tool, 1, 4, 1);
	expect(styleNamed(await saveDocx(tool), "Heading 1")).toMatchObject({ size: 16, bold: true });
	await tool.run("design.delete-style-set", { name });
	expect(await problemAfter(tool, () => tool.run("design.style-set", { set: name }))).toBe(
		`There is no style set named ${name}.`,
	);
	expect(textsIn(tool)).toEqual([typed]);
	expect(sizesAt(tool, 1)).toEqual([11]);
	expectSpacing(tool, 1, 4, 1);
});

test("press.style-sets.reset", async () => {
	const report = makeDocument(random("press.style-sets.reset"));
	const bytes = writeDocx({ ...report.spec, theme: HARBOR });
	const tool = await openFile({ name: report.file.name, bytes });
	await tool.run("design.style-set", { set: "Banner" });
	await tool.run("design.paragraph-spacing", { preset: "relaxed" });
	expect(sizesAt(tool, 3)).toEqual([11]);
	await tool.run("design.reset-style-set");
	expect(tool.state().document.styleSet).toBe("Openware");
	expect(sizesAt(tool, 3)).toEqual([12]);
	expectSpacing(tool, 3, 8, 1.16);
	for (const run of paragraphAt(tool, 2).runs) {
		expect(run).toMatchObject({ size: 20, colour: { theme: "Accent 1, Darker 25%" } });
	}
	expect(isShaded(paragraphAt(await saveDocx(tool), 2))).toBe(false);
	expect(tool.state().document.theme.name).toBe("Harbor");
});

test("press.style-sets.settings", async () => {
	const tool = await openFixture("report.docx");
	await expectSettings(tool, "press.style-sets");
	await tool.run("design.save-style-set", { name: "Custom 1" });
	expect((await dialogSettings(tool, "design.save-style-set")).name).toBe("Custom 2");
});
