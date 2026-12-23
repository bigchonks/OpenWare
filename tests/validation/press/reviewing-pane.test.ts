import { expect, test } from "vitest";
import type { PressReviewingPane } from "../../../packages/tool-sdk/src/headless/index.ts";
import { expectSelected, openFile, type Press, place, random } from "./support.ts";
import { type MadeReview, makeReview } from "./support-review.ts";

const pane = (tool: Press): PressReviewingPane | null => tool.state().reviewingPane;

/** Each entry as [kind, author, text], in order. */
const entriesOf = (tool: Press) =>
	pane(tool)?.entries.map(({ kind, author, text }) => [kind, author, text]);

/** A made review.docx open with the Reviewing pane shown vertical. */
async function openPane(label: string): Promise<{ tool: Press; review: MadeReview }> {
	const review = makeReview(random(label));
	const tool = await openFile(review.file);
	await tool.run("tracking.reviewing-pane", { as: "vertical" });
	return { tool, review };
}

test("press.reviewing-pane.counts", async () => {
	const { tool, review } = await openPane("press.reviewing-pane.counts");
	expect(pane(tool)).toMatchObject({
		...{ as: "vertical", total: 6, insertions: 1, deletions: 1 },
		...{ moves: 0, formatting: 1, comments: 3 },
	});
	const entries = entriesOf(tool);
	expect(entries).toHaveLength(6);
	expect(entries?.slice(0, 2)).toEqual([
		["Inserted", review.sam, `${review.very.text} `],
		["Commented", review.sam, review.first],
	]);
	expect(entries).toContainEqual(["Commented", review.sam, review.reply]);
});

test("press.reviewing-pane.follows", async () => {
	const { tool, review } = await openPane("press.reviewing-pane.follows");
	await tool.run("comment.delete", { comment: 2 });
	expect(pane(tool)?.total).toBe(4);
	await tool.run("tracking.accept-all");
	expect(pane(tool)?.total).toBe(1);
	expect(entriesOf(tool)).toEqual([["Commented", review.sam, review.first]]);
});

test("press.reviewing-pane.select", async () => {
	const { tool, review } = await openPane("press.reviewing-pane.select");
	await place(tool, 1);
	const entry = pane(tool)?.entries.find((each) => each.kind === "Formatted");
	expect(entry?.change).toBe(2);
	await tool.run("tracking.select", { change: 2 });
	expectSelected(tool, { paragraph: 1, start: review.fox.start, end: review.fox.end });
});

test("press.reviewing-pane.filter", async () => {
	const { tool, review } = await openPane("press.reviewing-pane.filter");
	await tool.run("tracking.show-reviewer", { reviewer: review.sam, on: false });
	expect(pane(tool)?.total).toBe(2);
	expect(entriesOf(tool)).toEqual([
		["Formatted", review.ana, review.fox.text],
		["Commented", review.ana, review.second],
	]);
});

test("press.reviewing-pane.horizontal", async () => {
	const { tool } = await openPane("press.reviewing-pane.horizontal");
	const entries = entriesOf(tool);
	await tool.run("tracking.reviewing-pane", { as: "horizontal" });
	expect(pane(tool)).toMatchObject({ as: "horizontal", total: 6 });
	expect(entriesOf(tool)).toEqual(entries);
	await tool.run("tracking.reviewing-pane", { as: "horizontal" });
	expect(pane(tool)).toBeNull();
});
