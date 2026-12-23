import { expect, test } from "vitest";
import {
	makeDeck,
	numbers,
	openFile,
	random,
	type Slides,
	savePptx,
	slideNames,
	word,
} from "./support.ts";

/** The sections as the thumbnail pane shows them: each one's name and slides. */
const sectionsOf = (tool: Slides) =>
	tool.state().sections.map(({ name, slides }) => ({ name, slides }));

/**
 * A deck made for the test, open with two sections: Default Section, holding the slides before
 * `at`, and one named `name`, added at slide `at` and holding it and the slides after it.
 */
async function withSections(id: string) {
	const values = random(id);
	const deck = makeDeck(values, { slides: values.int(3, 5) });
	const count = deck.titles.length;
	const at = values.int(2, count);
	const name = word(values, deck.titles);
	const tool = await openFile(deck.file);
	await tool.run("slide.select", { slide: at });
	await tool.run("section.add", { name });
	return { values, deck, count, at, name, tool };
}

test("slides.sections.add", async () => {
	const { count, at, name, tool } = await withSections("slides.sections.add");
	const expected = [
		{ name: "Default Section", slides: numbers(1, at - 1) },
		{ name, slides: numbers(at, count) },
	];
	expect(sectionsOf(tool)).toEqual(expected);
	const pptx = await savePptx(tool);
	expect(pptx.sections).toEqual(expected);
});

test("slides.sections.untitled", async () => {
	const deck = makeDeck(random("slides.sections.untitled"));
	const tool = await openFile(deck.file);
	await tool.run("slide.select", { slide: 1 });
	await tool.run("section.add");
	expect(sectionsOf(tool)).toEqual([{ name: "Untitled Section", slides: [1, 2, 3] }]);
});

test("slides.sections.rename-remove", async () => {
	const { values, deck, count, at, name, tool } = await withSections(
		"slides.sections.rename-remove",
	);
	const main = word(values, [...deck.titles, name]);
	await tool.run("section.rename", { section: 2, name: main });
	expect(sectionsOf(tool)).toEqual([
		{ name: "Default Section", slides: numbers(1, at - 1) },
		{ name: main, slides: numbers(at, count) },
	]);
	await tool.run("section.remove", { section: 2 });
	expect(sectionsOf(tool)).toEqual([{ name: "Default Section", slides: numbers(1, count) }]);
});

test("slides.sections.move", async () => {
	const { deck, count, at, name, tool } = await withSections("slides.sections.move");
	await tool.run("section.move-up", { section: 2 });
	expect(slideNames(tool)).toEqual([...deck.titles.slice(at - 1), ...deck.titles.slice(0, at - 1)]);
	const moved = count - at + 1;
	expect(sectionsOf(tool)).toEqual([
		{ name, slides: numbers(1, moved) },
		{ name: "Default Section", slides: numbers(moved + 1, count) },
	]);
});

test("slides.sections.collapse", async () => {
	const { deck, tool } = await withSections("slides.sections.collapse");
	await tool.run("section.collapse-all");
	expect(tool.state().sections.map((section) => section.collapsed)).toEqual([true, true]);
	expect(slideNames(tool)).toEqual(deck.titles);
	await tool.run("section.expand-all");
	expect(tool.state().sections.map((section) => section.collapsed)).toEqual([false, false]);
	await tool.run("section.remove-all");
	expect(tool.state().sections).toEqual([]);
	expect(slideNames(tool)).toEqual(deck.titles);
	expect(tool.state().slides.map((slide) => slide.section)).toEqual(deck.titles.map(() => null));
});

test("slides.sections.with-slides", async () => {
	const { deck, at, tool } = await withSections("slides.sections.with-slides");
	await tool.run("section.remove-with-slides", { section: 2 });
	expect(slideNames(tool)).toEqual(deck.titles.slice(0, at - 1));
	expect(sectionsOf(tool)).toEqual([{ name: "Default Section", slides: numbers(1, at - 1) }]);
});
