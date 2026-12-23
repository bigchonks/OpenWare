import { expect, test } from "vitest";
import { makeDeck, openFile, random, savePptx, selectObjects, slideAt } from "./support.ts";
import { boxAndCircle, phrase, remade } from "./support-review.ts";

test("slides.comments.new", async () => {
	const values = random("slides.comments.new");
	const deck = makeDeck(values);
	const [box] = boxAndCircle(deck);
	const text = phrase(values, deck.titles);
	const tool = await openFile(deck.file);
	await selectObjects(tool, 3, box.name);
	await tool.run("comment.new");
	await tool.run("comment.post", { text });
	expect(tool.state().taskPane).toBe("Comments");
	expect(slideAt(tool, 3).comments).toEqual([
		expect.objectContaining({ author: "Guest", text, anchor: box.name }),
	]);
	const saved = await savePptx(tool);
	expect(
		saved.slides[2]?.comments.map((each) => ({ author: each.author, text: each.text })),
	).toEqual([{ author: "Guest", text }]);
});

test("slides.comments.author", async () => {
	const values = random("slides.comments.author");
	const deck = makeDeck(values);
	const author = phrase(values, deck.titles);
	const text = phrase(values, [...deck.titles, ...author.split(" ")]);
	const tool = await openFile(deck.file);
	await tool.run("slide.select", { slide: 2 });
	await tool.run("comment.new");
	await tool.run("comment.post", { text, author });
	expect(slideAt(tool, 2).comments).toEqual([
		expect.objectContaining({ author, text, anchor: null }),
	]);
});

test("slides.comments.reply-resolve", async () => {
	const values = random("slides.comments.reply-resolve");
	const deck = makeDeck(values);
	const [text, reply, later] = [phrase(values), phrase(values), phrase(values)];
	const tool = await openFile(deck.file);
	await tool.run("slide.select", { slide: 3 });
	await tool.run("comment.new");
	await tool.run("comment.post", { text });
	await tool.run("comment.reply", { comment: 1, text: reply });
	await tool.run("comment.resolve", { comment: 1, on: true });
	const saved = (await savePptx(tool)).slides[2]?.comments;
	const summary = saved?.map((each) => ({
		text: each.text,
		resolved: each.resolved,
		replies: each.replies,
	}));
	expect(summary).toEqual([{ text, resolved: true, replies: [{ author: "Guest", text: reply }] }]);
	await tool.run("comment.resolve", { comment: 1, on: false });
	expect(slideAt(tool, 3).comments[0]?.resolved).toBe(false);
	await tool.run("comment.reply", { comment: 1, text: later });
	expect(slideAt(tool, 3).comments[0]?.replies.map((each) => each.text)).toEqual([reply, later]);
});

test("slides.comments.edit-delete", async () => {
	const values = random("slides.comments.edit-delete");
	const deck = makeDeck(values);
	const [text, reply, edited] = [phrase(values), phrase(values), phrase(values)];
	const tool = await openFile(deck.file);
	await tool.run("slide.select", { slide: 3 });
	await tool.run("comment.new");
	await tool.run("comment.post", { text });
	await tool.run("comment.reply", { comment: 1, text: reply });
	await tool.run("comment.edit", { comment: 1, text: edited });
	expect(slideAt(tool, 3).comments[0]?.text).toBe(edited);
	await tool.run("comment.delete", { comment: 1, reply: 1 });
	expect(slideAt(tool, 3).comments[0]?.replies).toEqual([]);
	await tool.run("comment.delete", { comment: 1 });
	expect(slideAt(tool, 3).comments).toEqual([]);
	expect(tool.state().disabled).toContain("comment.delete");
});

test("slides.comments.next", async () => {
	const values = random("slides.comments.next");
	const made = makeDeck(values);
	const comments = [1, 3].map((slide) => ({ slide, author: phrase(values), text: phrase(values) }));
	const deck = remade(made, { ...made.spec, comments });
	const tool = await openFile(deck.file);
	await tool.run("slide.select", { slide: 2 });
	await tool.run("comment.next");
	expect(tool.state().current).toBe(3);
	expect(tool.state().selection.comment).toBe(1);
	expect(tool.state().disabled).toContain("comment.next");
	await tool.run("comment.previous");
	expect(tool.state().current).toBe(1);
	expect(tool.state().selection.comment).toBe(1);
});

test("slides.comments.delete-all", async () => {
	const values = random("slides.comments.delete-all");
	const made = makeDeck(values);
	const comments = [3, 3, 1].map((slide) => ({
		slide,
		author: phrase(values),
		text: phrase(values),
	}));
	const deck = remade(made, { ...made.spec, comments });
	const tool = await openFile(deck.file);
	await tool.run("slide.select", { slide: 3 });
	await tool.run("comment.delete-slide");
	expect(slideAt(tool, 3).comments).toEqual([]);
	expect(slideAt(tool, 1).comments.map((comment) => comment.text)).toEqual([comments[2]?.text]);
	await tool.run("comment.delete-all", { confirm: true });
	expect(tool.state().slides.flatMap((slide) => slide.comments)).toEqual([]);
	const saved = await savePptx(tool);
	expect(saved.slides.flatMap((slide) => slide.comments)).toEqual([]);
});
