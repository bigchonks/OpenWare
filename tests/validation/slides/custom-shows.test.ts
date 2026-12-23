import { expect, test } from "vitest";
import { makeDeck, openFile, problemAfter, random, savePptx, word } from "./support.ts";
import { printed } from "./support-files.ts";
import { expectPage } from "./support-review.ts";
import { savedCustomShows, showOf, type Values } from "./support-show.ts";

/** A custom show's name made from `values`, such as Kovami show, unlike `taken`. */
function showName(values: Values, taken: readonly string[] = []): string {
	return `${word(
		values,
		taken.map((name) => name.split(" ")[0] ?? ""),
	)} show`;
}

/** Two different slide positions of a deck of `count` slides, in an order drawn from `values`. */
function twoSlides(values: Values, count: number): [number, number] {
	const [first = 1, second = 2] = values.shuffle(Array.from({ length: count }, (_, i) => i + 1));
	return [first, second];
}

test("slides.custom-shows.define", async () => {
	const values = random("slides.custom-shows.define");
	const deck = makeDeck(values, { slides: values.int(3, 5) });
	const name = showName(values);
	const slide = values.int(1, deck.titles.length);
	const tool = await openFile(deck.file);
	await tool.run("show.custom-new", { name, slides: [slide] });
	expect(tool.state().presentation.customShows).toEqual([{ name, slides: [slide] }]);
	expect(savedCustomShows(await savePptx(tool))).toEqual([{ name, slides: [slide] }]);
});

test("slides.custom-shows.run", async () => {
	const values = random("slides.custom-shows.run");
	const deck = makeDeck(values, { slides: values.int(3, 5) });
	const name = showName(values);
	const slides = twoSlides(values, deck.titles.length);
	const tool = await openFile(deck.file);
	await tool.run("show.custom-new", { name, slides });
	await tool.run("show.custom-run", { show: name });
	expect(showOf(tool)).toMatchObject({ slide: slides[0], screen: "slide" });
	await tool.run("show.next");
	expect(showOf(tool)).toMatchObject({ slide: slides[1], screen: "slide" });
	await tool.run("show.next");
	expect(showOf(tool).screen).toBe("end");
});

test("slides.custom-shows.manage", async () => {
	const values = random("slides.custom-shows.manage");
	const deck = makeDeck(values);
	const short = showName(values);
	const long = showName(values, [short]);
	const tool = await openFile(deck.file);
	await tool.run("show.custom-new", { name: short, slides: [1] });
	await tool.run("show.custom-copy", { show: short });
	expect(tool.state().presentation.customShows).toEqual([
		{ name: short, slides: [1] },
		{ name: `Copy of ${short}`, slides: [1] },
	]);
	await tool.run("show.custom-edit", { show: `Copy of ${short}`, name: long, slides: [1, 2] });
	const problem = await problemAfter(tool, () =>
		tool.run("show.custom-new", { name: long, slides: [3] }),
	);
	expect(problem).not.toBe("");
	await tool.run("show.custom-remove", { show: short });
	expect(tool.state().presentation.customShows).toEqual([{ name: long, slides: [1, 2] }]);
});

test("slides.custom-shows.set-up", async () => {
	const values = random("slides.custom-shows.set-up");
	const deck = makeDeck(values, { slides: values.int(3, 5) });
	const name = showName(values);
	const slides = twoSlides(values, deck.titles.length);
	const tool = await openFile(deck.file);
	await tool.run("show.custom-new", { name, slides });
	await tool.run("show.set-up", { slides: "custom", customShow: name });
	await tool.run("show.from-beginning");
	expect(showOf(tool).slide).toBe(slides[0]);
	await tool.run("show.next");
	expect(showOf(tool).slide).toBe(slides[1]);
});

test("slides.custom-shows.print", async () => {
	const values = random("slides.custom-shows.print");
	const deck = makeDeck(values, { slides: values.int(3, 5) });
	const name = showName(values);
	const slides = twoSlides(values, deck.titles.length).sort((a, b) => b - a);
	const tool = await openFile(deck.file);
	await tool.run("show.custom-new", { name, slides });
	const { pdf } = await printed(tool, { range: "show", show: name });
	expect(pdf.pages).toHaveLength(2);
	for (const [index, slide] of slides.entries()) {
		expectPage(pdf, index, [deck.titles[slide - 1] ?? ""]);
	}
});
