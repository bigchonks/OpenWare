import { expect, test } from "vitest";
import { makeDeck, numbers, openFile, openFixture, random, slideNames, word } from "./support.ts";

test("slides.slide-sorter.grid", async () => {
	const values = random("slides.slide-sorter.grid");
	const count = values.int(3, 6);
	const deck = makeDeck(values, { slides: count });
	const position = values.int(1, count);
	const tool = await openFile(deck.file);
	await tool.run("slide.select", { slide: position });
	await tool.run("view.slide-sorter");
	const { view, shown, selection, status } = tool.state();
	expect(view).toBe("slide-sorter");
	expect(slideNames(tool)).toEqual(deck.titles);
	expect(selection.slides).toEqual([position]);
	expect(shown).toContain("slide-sorter");
	for (const part of ["thumbnails", "slide-editor", "notes"] as const) {
		expect(shown).not.toContain(part);
	}
	expect(status).toBe(`Slide ${position} of ${count}`);
});

test("slides.slide-sorter.move", async () => {
	const values = random("slides.slide-sorter.move");
	const count = values.int(3, 6);
	const deck = makeDeck(values, { slides: count });
	const from = values.int(1, count);
	const to = values.pick(numbers(1, count).filter((position) => position !== from));
	const moved = deck.titles.filter((_, index) => index !== from - 1);
	moved.splice(to - 1, 0, deck.titles[from - 1] ?? "");
	const tool = await openFile(deck.file);
	await tool.run("view.slide-sorter");
	await tool.run("slide.select", { slide: from });
	await tool.run("slide.move", { to });
	expect(slideNames(tool)).toEqual(moved);
	expect(tool.state().selection.slides).toEqual([to]);
});

test("slides.slide-sorter.open", async () => {
	const values = random("slides.slide-sorter.open");
	const deck = makeDeck(values);
	const position = values.int(1, 3);
	const tool = await openFile(deck.file);
	await tool.run("view.slide-sorter");
	// A double-click on a slide in Slide Sorter: it selects the slide, then opens it in Normal view.
	await tool.run("slide.select", { slide: position });
	await tool.run("view.normal");
	expect(tool.state().view).toBe("normal");
	expect(tool.state().current).toBe(position);
});

test("slides.slide-sorter.zoom", async () => {
	const values = random("slides.slide-sorter.zoom");
	const percent = values.pick(numbers(10, 400).filter((each) => each !== 100));
	const tool = await openFixture("deck.pptx");
	await tool.run("view.zoom", { percent });
	expect(tool.state().zoom.percent).toBe(percent);
	await tool.run("view.slide-sorter");
	expect(tool.state().zoom.percent).toBe(100);
	await tool.run("view.zoom-out");
	expect(tool.state().zoom.percent).toBe(90);
	await tool.run("view.normal");
	expect(tool.state().zoom.percent).toBe(percent);
});

test("slides.slide-sorter.sections", async () => {
	const values = random("slides.slide-sorter.sections");
	const count = values.int(3, 6);
	const deck = makeDeck(values, { slides: count });
	const start = values.int(2, count);
	const name = word(values, [...deck.titles, "Default", "Section"]);
	const tool = await openFile(deck.file);
	await tool.run("slide.select", { slide: start });
	await tool.run("section.add", { name });
	await tool.run("view.slide-sorter");
	const sections = () =>
		tool.state().sections.map((section) => [section.name, section.slides, section.collapsed]);
	expect(sections()).toEqual([
		["Default Section", numbers(1, start - 1), false],
		[name, numbers(start, count), false],
	]);
	await tool.run("section.collapse", { section: 2, on: true });
	expect(sections()).toEqual([
		["Default Section", numbers(1, start - 1), false],
		[name, numbers(start, count), true],
	]);
});

test("slides.slide-sorter.unavailable", async () => {
	const tool = await openFixture("deck.pptx");
	await tool.run("view.slide-sorter");
	expect(tool.state().disabled).toEqual(
		expect.arrayContaining([
			"view.notes",
			"view.ruler",
			"view.gridlines",
			"view.guides",
			"text.bold",
		]),
	);
});
