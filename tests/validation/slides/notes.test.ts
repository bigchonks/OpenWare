import { expect, test } from "vitest";
import { makeDeck, openFile, openFixture, random, savePptx, slideAt, word } from "./support.ts";

test("slides.notes.per-slide", async () => {
	const values = random("slides.notes.per-slide");
	const deck = makeDeck(values);
	const empty = values.pick([1, 3]);
	const tool = await openFile(deck.file);
	await tool.run("slide.select", { slide: 2 });
	expect(slideAt(tool, 2).notes).toBe(deck.notes);
	await tool.run("slide.select", { slide: empty });
	expect(slideAt(tool, empty).notes).toBe("");
	expect(tool.state().notesPrompt).toBe("Click to add notes");
});

test("slides.notes.typing", async () => {
	const values = random("slides.notes.typing");
	const deck = makeDeck(values);
	const typed = values.pick([1, 3]);
	const text = `${word(values, deck.titles)} ${word(values, deck.titles).toLowerCase()}`;
	const tool = await openFile(deck.file);
	await tool.run("slide.select", { slide: typed });
	await tool.run("slide.notes", { text });
	const pptx = await savePptx(tool);
	expect(pptx.slides.map((slide) => slide.notes)).toEqual(
		[1, 2, 3].map((position) => (position === typed ? text : position === 2 ? deck.notes : "")),
	);
});

test("slides.notes.toggle", async () => {
	const values = random("slides.notes.toggle");
	const deck = makeDeck(values);
	const tool = await openFile(deck.file);
	await tool.run("slide.select", { slide: 2 });
	await tool.run("view.notes");
	expect(tool.state().shown).not.toContain("notes");
	await tool.run("view.notes");
	expect(tool.state().shown).toContain("notes");
	expect(tool.state().current).toBe(2);
	expect(slideAt(tool, 2).notes).toBe(deck.notes);
});

test("slides.notes.unavailable", async () => {
	const tool = await openFixture("deck.pptx");
	await tool.run("view.slide-sorter");
	expect(tool.state().view).toBe("slide-sorter");
	expect(tool.state().disabled).toContain("view.notes");
});

test("slides.notes.copied", async () => {
	const values = random("slides.notes.copied");
	const deck = makeDeck(values);
	const text = word(values, [...deck.titles, ...deck.notes.split(" ")]);
	const tool = await openFile(deck.file);
	await tool.run("slide.select", { slide: 2 });
	await tool.run("slide.duplicate");
	expect(tool.state().slides).toHaveLength(4);
	expect(tool.state().current).toBe(3);
	expect(slideAt(tool, 3).notes).toBe(deck.notes);
	await tool.run("slide.notes", { text });
	expect(slideAt(tool, 3).notes).toBe(text);
	expect(slideAt(tool, 2).notes).toBe(deck.notes);
});
