import { expect, test } from "vitest";
import { makeDeck, openFile, openFixture, random, readPptx, slideAt } from "./support.ts";
import { viewProperties } from "./support-design.ts";

test("slides.views.menu", async () => {
	const values = random("slides.views.menu");
	const deck = makeDeck(values);
	const position = values.int(1, 3);
	const tool = await openFile(deck.file);
	await tool.run("slide.select", { slide: position });
	await tool.run("view.slide-sorter");
	expect(tool.state().view).toBe("slide-sorter");
	await tool.run("view.outline");
	expect(tool.state().view).toBe("outline");
	expect(tool.state().status).toBe("Outline");
	await tool.run("view.normal");
	expect(tool.state().view).toBe("normal");
	expect(tool.state().current).toBe(position);
});

test("slides.views.status-buttons", async () => {
	const tool = await openFixture("deck.pptx");
	expect(tool.state().view).toBe("normal");
	await tool.run("view.slide-sorter");
	expect(tool.state().view).toBe("slide-sorter");
	await tool.run("view.normal");
	expect(tool.state().view).toBe("normal");
});

test("slides.views.notes-page", async () => {
	const values = random("slides.views.notes-page");
	const count = values.int(3, 6);
	const deck = makeDeck(values, { slides: count });
	const tool = await openFile(deck.file);
	await tool.run("slide.select", { slide: 2 });
	await tool.run("view.notes-page");
	expect(tool.state().view).toBe("notes-page");
	expect(tool.state().status).toBe(`Notes 2 of ${count}`);
	expect(slideAt(tool, 2).notesPage).toEqual(expect.arrayContaining(["slide-image", "body"]));
	expect(slideAt(tool, 2).notes).toBe(deck.notes);
	await tool.run("slide.next");
	expect(tool.state().status).toBe(`Notes 3 of ${count}`);
	expect(tool.state().current).toBe(3);
	expect(slideAt(tool, 3).notesPage).toContain("body");
	expect(slideAt(tool, 3).notes).toBe("");
});

test("slides.views.reading", async () => {
	const values = random("slides.views.reading");
	const deck = makeDeck(values);
	const position = values.int(1, 3);
	const tool = await openFile(deck.file);
	await tool.run("slide.select", { slide: position });
	await tool.run("view.reading");
	const { view, current, shown } = tool.state();
	expect(view).toBe("reading");
	expect(current).toBe(position);
	expect(shown).toContain("reading-view");
	for (const part of ["thumbnails", "slide-editor", "notes"] as const) {
		expect(shown).not.toContain(part);
	}
	await tool.run("view.reading", { on: false });
	expect(tool.state().view).toBe("normal");
	expect(tool.state().current).toBe(position);
});

test("slides.views.saved", async () => {
	const values = random("slides.views.saved");
	const deck = makeDeck(values);
	const tool = await openFile(deck.file);
	await tool.run("view.slide-sorter");
	const file = await tool.save();
	expect(viewProperties(readPptx(file)).attributes.lastView).toBe("sldSorterView");
	const reopened = await openFile(file);
	expect(reopened.state().view).toBe("slide-sorter");
});
