import { expect, test } from "vitest";
import {
	expectCursor,
	expectSelected,
	type MadeReport,
	makeChapters,
	makeDocument,
	openFile,
	type Press,
	paragraphAt,
	place,
	problemAfter,
	random,
	selectText,
	stylesIn,
	tableCount,
	textAt,
	textsIn,
	word,
} from "./support.ts";

/** Opens a made report, whose headings are paragraphs 2, 4 and 6 at levels 1, 2 and 1, with the pane shown. */
async function withPane(report: MadeReport): Promise<Press> {
	const tool = await openFile(report.file);
	await tool.run("view.navigation-pane", { on: true });
	return tool;
}

const headings = (tool: Press) =>
	tool.state().navigation.headings.map(({ text, level }) => [text, level]);

test("press.navigation-pane.headings", async () => {
	const values = random("press.navigation-pane.headings");
	const report = makeDocument(values);
	const tool = await openFile(report.file);
	await selectText(tool, 3, report.word(3, values.int(2, 8)).text);
	await tool.run("view.navigation-pane");
	expect(tool.state().navigation).toMatchObject({ shown: true, tab: "headings" });
	expect(headings(tool)).toEqual([
		[report.paragraph(2).text, 1],
		[report.paragraph(4).text, 2],
		[report.paragraph(6).text, 1],
	]);
	await tool.run("outline.go-to-heading", { heading: 2 });
	expectCursor(tool, 4, 0);
});

test("press.navigation-pane.pages", async () => {
	const values = random("press.navigation-pane.pages");
	const book = makeChapters(values, values.int(4, 7));
	const page = values.int(2, book.count);
	const tool = await openFile(book.file);
	await tool.run("view.navigation-pane", { on: true, tab: "pages" });
	expect(tool.state().navigation).toMatchObject({ shown: true, tab: "pages" });
	await tool.run("view.navigation-page", { page });
	expectCursor(tool, 4 * page - 3, 0);
	expect(tool.state().status).toBe(`Page ${page} of ${book.count}`);
	const missing = book.count + values.int(1, 9);
	const problem = await problemAfter(tool, () =>
		tool.run("view.navigation-page", { page: missing }),
	);
	expect(problem).toBe(`There is no page ${missing}.`);
	expectCursor(tool, 4 * page - 3, 0);
});

test("press.navigation-pane.levels", async () => {
	const tool = await withPane(makeDocument(random("press.navigation-pane.levels")));
	const before = stylesIn(tool);
	const styles = () => [2, 4, 6].map((number) => paragraphAt(tool, number).style);
	await tool.run("outline.demote-heading", { heading: 1 });
	expect(styles()).toEqual(["Heading 2", "Heading 3", "Heading 1"]);
	for (let time = 1; time <= 2; time++) {
		await tool.run("outline.promote-heading", { heading: 1 });
		expect(stylesIn(tool), `after Promote ${time}`).toEqual(before);
	}
});

test("press.navigation-pane.move", async () => {
	const report = makeDocument(random("press.navigation-pane.move"));
	const tool = await withPane(report);
	const shape = () =>
		tool.state().body.map((block) => (block.kind === "table" ? "table" : block.style));
	const [texts, before] = [textsIn(tool), shape()];
	await tool.run("outline.move-heading", { heading: 3, to: 1, where: "before" });
	expect(textsIn(tool)).toEqual([...texts.slice(0, 1), ...texts.slice(5), ...texts.slice(1, 5)]);
	// The table is the eleventh of the twelve blocks, between paragraphs 10 and 11.
	expect(shape()).toEqual([...before.slice(0, 1), ...before.slice(5), ...before.slice(1, 5)]);
	await tool.run("edit.undo");
	expect(textsIn(tool)).toEqual(texts);
	expect(shape()).toEqual(before);
});

test("press.navigation-pane.add", async () => {
	const values = random("press.navigation-pane.add");
	const report = makeDocument(values);
	const added = word(values);
	const tool = await withPane(report);
	const texts = textsIn(tool);
	await tool.run("outline.new-heading", { heading: 1, where: "sub" });
	await tool.run("text.type", { text: added });
	expect(textsIn(tool)).toEqual([...texts.slice(0, 5), added, ...texts.slice(5)]);
	expect(paragraphAt(tool, 6).style).toBe("Heading 2");
	expect(headings(tool)[3]).toEqual([textAt(tool, 7), 1]);
});

test("press.navigation-pane.delete", async () => {
	const report = makeDocument(random("press.navigation-pane.delete"));
	const tool = await withPane(report);
	const texts = textsIn(tool);
	await place(tool, 1);
	await tool.run("outline.select-heading", { heading: 3 });
	expectSelected(tool, { paragraph: 6, start: 0, to: 11, end: report.paragraph(11).text.length });
	expect(tool.state().selection.text).toContain(report.table[1]?.[0]);
	await tool.run("outline.delete-heading", { heading: 3 });
	expect(textsIn(tool)).toEqual(texts.slice(0, 5));
	expect(tableCount(tool)).toBe(0);
});
