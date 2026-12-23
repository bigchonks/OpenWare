import { expect, test } from "vitest";
import type { PressComment } from "../../../packages/tool-sdk/src/headless/index.ts";
import {
	descendants,
	makeDocument,
	makeLine,
	openFile,
	type Press,
	place,
	problemAfter,
	random,
	saveDocx,
	selectText,
	textAt,
	word,
} from "./support.ts";
import { comment, disabledOf, makeReview } from "./support-review.ts";

/** Comment `number` of the state; throws when there is none. */
function commentAt(tool: Press, number: number): PressComment {
	const { comments } = tool.state();
	const found = comments[number - 1];
	if (found === undefined) throw new Error(`There is no comment ${number} of ${comments.length}`);
	return found;
}

const textsOf = (tool: Press): string[] => tool.state().comments.map((each) => each.text);

test("press.comments.new", async () => {
	const values = random("press.comments.new");
	const report = makeDocument(values);
	const chosen = report.word(3, values.int(2, 8));
	const text = `${word(values)} ${word(values).toLowerCase()}`;
	const { start, end } = chosen;
	const tool = await openFile(report.file);
	await selectText(tool, 3, chosen.text);
	await tool.run("comment.new");
	await tool.run("comment.post", { text });
	expect(tool.state().comments).toHaveLength(1);
	const posted = { author: "Guest", text, paragraph: 3, start, end };
	expect(commentAt(tool, 1)).toMatchObject(posted);
	const docx = await saveDocx(tool);
	const part = docx.related(docx.main, "comments") ?? "";
	expect(descendants(docx.xml(part), "w:comment")).toHaveLength(1);
	expect(docx.comments[0]).toMatchObject({ ...posted, on: chosen.text });
});

test("press.comments.reply-resolve", async () => {
	const values = random("press.comments.reply-resolve");
	const review = makeReview(values);
	const [text, author] = [word(values), `${word(values)} ${word(values)}`];
	const tool = await openFile(review.file);
	await tool.run("comment.reply", { comment: 1, text, author });
	await tool.run("comment.resolve", { comment: 1, on: true });
	const refused = () => tool.run("comment.reply", { comment: 2, text });
	expect(await problemAfter(tool, refused)).toBe("This comment is resolved. Reopen it to reply.");
	expect(commentAt(tool, 1)).toMatchObject({ resolved: true, replies: [{ author, text }] });
	expect(commentAt(tool, 2).replies).toHaveLength(1);
	const saved = (await saveDocx(tool)).comments[0];
	expect(saved).toMatchObject({ text: review.first, resolved: true, replies: [{ author, text }] });
});

test("press.comments.edit", async () => {
	const values = random("press.comments.edit");
	const review = makeReview(values);
	const text = `${word(values)} ${word(values).toLowerCase()}`;
	const tool = await openFile(review.file);
	await tool.run("comment.edit", { comment: 1, text });
	await tool.run("comment.delete", { comment: 2, reply: 1 });
	await tool.run("comment.resolve", { comment: 2, on: false });
	const empty = () => tool.run("comment.reply", { comment: 2, text: "" });
	expect(await problemAfter(tool, empty)).toBe("A comment needs text.");
	expect(commentAt(tool, 1)).toMatchObject({ author: review.sam, text });
	expect(commentAt(tool, 2)).toMatchObject({ text: review.second, resolved: false, replies: [] });
});

test("press.comments.delete", async () => {
	const values = random("press.comments.delete");
	const line = makeLine(values);
	const tool = await openFile(line.file);
	await comment(tool, line.word(1, values.int(2, 6)).text, word(values));
	expect(tool.state().comments).toHaveLength(1);
	await tool.run("comment.delete");
	expect(tool.state().comments).toEqual([]);
	expect(disabledOf(tool, "comment.delete")).toEqual(["comment.delete"]);
	expect(textAt(tool, 1)).toBe(line.paragraph(1).text);
	expect(descendants((await saveDocx(tool)).document, "w:commentReference")).toEqual([]);
});

test("press.comments.next", async () => {
	const tool = await openFile(makeReview(random("press.comments.next")).file);
	await place(tool, 1);
	const selected: (number | null)[] = [];
	for (const way of ["next", "next", "next", "previous"]) {
		await tool.run(`comment.${way}`);
		selected.push(tool.state().selection.comment);
	}
	expect(selected).toEqual([1, 2, 1, 2]);
});

test("press.comments.delete-all", async () => {
	const review = makeReview(random("press.comments.delete-all"));
	const tool = await openFile(review.file);
	const changes = () => tool.state().changes.length;
	await tool.run("comment.delete-resolved");
	expect(textsOf(tool)).toEqual([review.first]);
	expect(changes()).toBe(3);
	await tool.run("comment.delete-all");
	expect(textsOf(tool)).toEqual([]);
	expect(disabledOf(tool, "comment.next")).toEqual(["comment.next"]);
	expect(changes()).toBe(3);
	await tool.run("edit.undo");
	expect(textsOf(tool)).toEqual([review.first]);
	expect(changes()).toBe(3);
});
