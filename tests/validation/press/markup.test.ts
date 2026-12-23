import { expect, test } from "vitest";
import {
	makeDocument,
	makeLine,
	openFile,
	type Press,
	paragraphAt,
	placeAtEnd,
	random,
	runsBetween,
	saveDocx,
	select,
	textAt,
	textsIn,
	word,
} from "./support.ts";
import { changesOf, makeReview, openTracked, wordsText } from "./support-review.ts";

const display = (tool: Press, view: string) => tool.run("tracking.display", { view });

/** Whether the first `text` of paragraph 1 is bold, all of it the same. */
function boldness(tool: Press, text: string): boolean[] {
	const start = textAt(tool, 1).indexOf(text);
	const runs = runsBetween(paragraphAt(tool, 1), start, start + text.length);
	return [...new Set(runs.map((run) => run.bold))];
}

test("press.markup.views", async () => {
	const review = makeReview(random("press.markup.views"));
	const tool = await openFile(review.file);
	expect(textAt(tool, 1)).toBe(review.all);
	for (const [view, text, bold] of [
		["Simple Markup", review.accepted, true],
		["No Markup", review.accepted, true],
		["Original", review.rejected, false],
	] as const) {
		await display(tool, view);
		expect(textAt(tool, 1), view).toBe(text);
		expect(boldness(tool, review.fox.text), view).toEqual([bold]);
		expect(changesOf(tool), view).toHaveLength(3);
	}
});

test("press.markup.edit", async () => {
	const values = random("press.markup.edit");
	const review = makeReview(values);
	const typed = ` ${word(values)}.`;
	const tool = await openTracked(review.file);
	await display(tool, "No Markup");
	await placeAtEnd(tool, 1);
	await tool.run("text.type", { text: typed });
	expect(textAt(tool, 1)).toBe(review.accepted + typed);
	const { changes } = await saveDocx(tool);
	expect(changes).toHaveLength(4);
	expect(changes[3]).toMatchObject({ kind: "inserted", author: "Guest", text: typed });
	await display(tool, "All Markup");
	expect(textAt(tool, 1)).toBe(review.all + typed);
});

test("press.markup.kinds", async () => {
	const review = makeReview(random("press.markup.kinds"));
	const tool = await openFile(review.file);
	await tool.run("tracking.show-markup", { kind: "Insertions and Deletions", on: false });
	expect(textAt(tool, 1)).toBe(review.accepted);
	expect(tool.state().changes.map(({ author, shown }) => [author, shown])).toEqual([
		[review.sam, false],
		[review.ana, true],
		[review.sam, false],
	]);
});

test("press.markup.people", async () => {
	const { file, sam, very, fox, lazy } = makeReview(random("press.markup.people"));
	const tool = await openFile(file);
	await tool.run("tracking.show-reviewer", { reviewer: sam, on: false });
	await tool.run("tracking.accept-shown");
	await tool.run("tracking.show-reviewer", { reviewer: "All Reviewers", on: true });
	expect(changesOf(tool)).toEqual([
		["Inserted", sam, `${very.text} `],
		["Deleted", sam, `${lazy.text} `],
	]);
	expect(boldness(tool, fox.text)).toEqual([true]);
});

test("press.markup.joined", async () => {
	const report = makeDocument(random("press.markup.joined"));
	const texts = report.paragraphs.map((paragraph) => paragraph.text);
	const tool = await openTracked(report.file);
	await placeAtEnd(tool, 4);
	await tool.run("text.delete");
	await display(tool, "No Markup");
	const joined = `${texts[3]}${texts[4]}`;
	expect(textsIn(tool)).toEqual([...texts.slice(0, 3), joined, ...texts.slice(5)]);
	await display(tool, "All Markup");
	expect(textsIn(tool)).toEqual(texts);
});

test("press.markup.count", async () => {
	const values = random("press.markup.count");
	const line = makeLine(values);
	const first = values.int(1, 4);
	const count = values.int(1, 2);
	const { start } = line.word(1, first);
	const { end } = line.word(1, first + count - 1);
	const tool = await openTracked(line.file);
	await select(tool, { paragraph: 1, start, end: end + 1 });
	await tool.run("text.delete");
	expect(textAt(tool, 1)).toBe(line.paragraph(1).text);
	expect(tool.state().wordCount).toBe(wordsText(line.paragraph(1).words.length - count));
});
