import { expect, test } from "vitest";
import {
	descendants,
	expectSelected,
	makeLine,
	openFile,
	type Press,
	paragraphAt,
	place,
	problemAfter,
	random,
	runsBetween,
	saveDocx,
	select,
	selectText,
	textAt,
	word,
} from "./support.ts";
import { changesOf, makeReview, openTracked, tracking } from "./support-review.ts";

/** Whether all of the first `text` of paragraph 1 is bold. */
function isBold(tool: Press, text: string): boolean {
	const start = textAt(tool, 1).indexOf(text);
	const runs = runsBetween(paragraphAt(tool, 1), start, start + text.length);
	return runs.length > 0 && runs.every((run) => run.bold);
}

/** A line with a word and a space typed at its start with Track Changes on. */
async function openTyped(label: string) {
	const values = random(label);
	const line = makeLine(values);
	const typed = `${word(values)} `;
	const tool = await openTracked(line.file);
	await place(tool, 1);
	await tool.run("text.type", { text: typed });
	expect(changesOf(tool)).toHaveLength(1);
	return { tool, typed, text: line.paragraph(1).text };
}

test("press.accept-reject.accept-all", async () => {
	const { tool, typed, text } = await openTyped("press.accept-reject.accept-all");
	await tool.run("tracking.accept-all");
	expect(textAt(tool, 1)).toBe(typed + text);
	expect(changesOf(tool)).toEqual([]);
	expect(tracking(tool)).toBe(true);
	expect(descendants((await saveDocx(tool)).document, "w:ins")).toEqual([]);
});

test("press.accept-reject.reject-all", async () => {
	const { tool, text } = await openTyped("press.accept-reject.reject-all");
	await tool.run("tracking.reject-all", { stop: true });
	expect(textAt(tool, 1)).toBe(text);
	expect(changesOf(tool)).toEqual([]);
	expect(tracking(tool)).toBe(false);
});

test("press.accept-reject.kinds", async () => {
	const review = makeReview(random("press.accept-reject.kinds"));
	const tool = await openFile(review.file);
	const before = changesOf(tool);
	expect(before).toHaveLength(3);
	await tool.run("tracking.accept-all");
	expect(textAt(tool, 1)).toBe(review.accepted);
	expect(isBold(tool, review.fox.text)).toBe(true);
	await tool.run("edit.undo");
	expect(changesOf(tool)).toEqual(before);
	await tool.run("tracking.reject-all");
	expect(textAt(tool, 1)).toBe(review.rejected);
	expect(isBold(tool, review.fox.text)).toBe(false);
	expect(changesOf(tool)).toEqual([]);
});

test("press.accept-reject.next", async () => {
	const values = random("press.accept-reject.next");
	const { file, very, fox, lazy, all } = makeReview(values);
	const tool = await openFile(file);
	await place(tool, 1);
	await tool.run("tracking.previous");
	expectSelected(tool, { paragraph: 1, start: lazy.start, end: lazy.end + 1 });
	await place(tool, 1);
	await tool.run("tracking.accept-next");
	expectSelected(tool, { paragraph: 1, start: very.start, end: very.end + 1 });
	expect(changesOf(tool)).toHaveLength(3);
	await tool.run("tracking.accept-next");
	expectSelected(tool, { paragraph: 1, start: fox.start, end: fox.end });
	expect(changesOf(tool).map(([kind]) => kind)).toEqual(["Formatted", "Deleted"]);
	expect(textAt(tool, 1)).toBe(all);
	// Typing over a word leaves two changes side by side, and each is the next one in its turn.
	const line = makeLine(values);
	const { text: old, start, end } = line.word(1, values.int(2, 6));
	const typed = word(values).toLowerCase();
	const replaced = await openTracked(line.file);
	await selectText(replaced, 1, old);
	await replaced.run("text.type", { text: typed });
	await place(replaced, 1);
	await replaced.run("tracking.next");
	expectSelected(replaced, { paragraph: 1, start, end });
	await replaced.run("tracking.next");
	expectSelected(replaced, { paragraph: 1, start: end, end: end + typed.length });
});

test("press.accept-reject.partial", async () => {
	const { file, sam, lazy, all } = makeReview(random("press.accept-reject.partial"));
	const { start, end } = lazy;
	const tool = await openFile(file);
	await select(tool, { paragraph: 1, start, end });
	await tool.run("tracking.reject");
	expect(textAt(tool, 1)).toBe(all);
	const { changes } = tool.state();
	expect(changes).toHaveLength(3);
	const left = { kind: "Deleted", author: sam, text: " ", start: end, end: end + 1 };
	expect(changes[2]).toMatchObject(left);
});

test("press.accept-reject.none", async () => {
	const line = makeLine(random("press.accept-reject.none"));
	const tool = await openFile(line.file);
	expect(await problemAfter(tool, () => tool.run("tracking.next"))).toBe(
		"There are no tracked changes in the document.",
	);
	expect(await problemAfter(tool, () => tool.run("tracking.accept"))).toBe(
		"There is no tracked change here.",
	);
	expect(textAt(tool, 1)).toBe(line.paragraph(1).text);
});
