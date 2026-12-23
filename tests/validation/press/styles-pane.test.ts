import { expect, test } from "vitest";
import {
	dialogSettings,
	expectNear,
	expectSettings,
	makeDocument,
	makeLine,
	openFile,
	openFixture,
	paragraphAt,
	place,
	problemAfter,
	random,
	selectText,
	stylesIn,
	TOLERANCE,
} from "./support.ts";
import { withParagraphs } from "./support-styles.ts";

test("press.styles-pane.list", async () => {
	const tool = await openFixture("fox.docx");
	await tool.run("style.pane");
	expect(tool.state().taskPane).toBe("Styles");
	expect(tool.state().stylesPane).toEqual([
		"Clear All",
		"Normal",
		"No Spacing",
		"Heading 1",
		"Heading 2",
		"Title",
		"Subtitle",
		"Subtle Emphasis",
		"Emphasis",
		"Intense Emphasis",
		"Strong",
		"Quote",
		"Intense Quote",
		"Subtle Reference",
		"Intense Reference",
		"Book Title",
		"List Paragraph",
	]);
});

test("press.styles-pane.next-heading", async () => {
	const report = makeDocument(random("press.styles-pane.next-heading"));
	const tool = await openFile(report.file);
	await tool.run("style.pane", { on: true });
	const listed = () => tool.state().stylesPane ?? [];
	expect(listed()[listed().indexOf("Heading 2") + 1]).toBe("Heading 3");
	await tool.run("style.pane-options", { showNextHeading: false });
	expect(listed()).toContain("Heading 2");
	expect(listed()).not.toContain("Heading 3");
	await tool.run("style.pane-options", { show: "In use" });
	expect(listed()[0]).toBe("Clear All");
	expect([...listed()].sort()).toEqual(
		["Clear All", "Normal", "Heading 1", "Heading 2", "Title", "List Paragraph"].sort(),
	);
});

test("press.styles-pane.select-all", async () => {
	const report = makeDocument(random("press.styles-pane.select-all"));
	const styles = report.paragraphs.map((paragraph) => paragraph.style);
	const tool = await openFile(report.file);
	expect(await tool.run("style.select-all", { style: "Heading 1" })).toBe(2);
	const { ranges } = tool.state().selection;
	expect(ranges.map(({ paragraph, start }) => [paragraph, start])).toEqual([
		[2, 0],
		[6, 0],
	]);
	await tool.run("style.apply", { style: "Heading 3" });
	expect(stylesIn(tool)).toEqual(
		styles.map((style) => (style === "Heading 1" ? "Heading 3" : style)),
	);
	expect(await problemAfter(tool, () => tool.run("style.select-all", { style: "Quote" }))).toBe(
		"Quote is not used in this document.",
	);
});

test("press.styles-pane.linked", async () => {
	const values = random("press.styles-pane.linked");
	const line = makeLine(values);
	const tool = await openFile(line.file);
	await selectText(tool, 1, line.word(1, values.int(2, 6)).text);
	await tool.run("style.pane-options", { disableLinked: true });
	await tool.run("style.apply", { style: "Heading 1" });
	const paragraph = paragraphAt(tool, 1);
	expect(paragraph.style).toBe("Heading 1");
	expect(paragraph.runs.map((run) => run.style)).toEqual(paragraph.runs.map(() => null));
});

test("press.styles-pane.reapply", async () => {
	const values = random("press.styles-pane.reapply");
	const report = makeDocument(values);
	const left = values.int(20, 80);
	const { style, text } = report.paragraph(2);
	const file = withParagraphs(report, { 2: { style, text, align: "centre", indent: { left } } });
	const tool = await openFile(file);
	await place(tool, 2);
	await tool.run("style.apply", { style: "Heading 1" });
	expect(paragraphAt(tool, 2)).toMatchObject({ style: "Heading 1", align: "left" });
	expectNear(paragraphAt(tool, 2).indent.left, 0, TOLERANCE.length, "the left indent");
	await tool.run("edit.undo");
	expect(paragraphAt(tool, 2)).toMatchObject({ style: "Heading 1", align: "centre" });
	expectNear(paragraphAt(tool, 2).indent.left, left, TOLERANCE.length, "the left indent undone");
});

test("press.styles-pane.settings", async () => {
	const tool = await openFixture("report.docx");
	await expectSettings(tool, "press.styles-pane");
	expect(await dialogSettings(tool, "style.pane-options")).toMatchObject({
		show: "Recommended",
		sort: "As Recommended",
		paragraphFormatting: false,
		fontFormatting: false,
		bulletFormatting: false,
		showNextHeading: true,
		hideBuiltInName: false,
	});
});
