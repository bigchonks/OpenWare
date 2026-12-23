import { expect, test } from "vitest";
import {
	dialogSettings,
	makeDeck,
	numbers,
	openFile,
	random,
	type Slides,
	savePptx,
	selectSlides,
	textOf,
	word,
	writePptx,
} from "./support.ts";

/** Every object's text on every slide. */
const slideTexts = (tool: Slides) => tool.state().slides.map((slide) => slide.objects.map(textOf));

test("slides.properties.set", async () => {
	const values = random("slides.properties.set");
	const deck = makeDeck(values);
	const taken = [...deck.titles];
	const drawn = () => {
		const made = word(values, taken);
		taken.push(made);
		return made;
	};
	const properties = {
		title: drawn(),
		subject: drawn(),
		author: drawn(),
		tags: `${drawn().toLowerCase()}; ${drawn().toLowerCase()}`,
		categories: drawn(),
		comments: drawn(),
	};
	const tool = await openFile(deck.file);
	const texts = slideTexts(tool);
	await tool.run("file.properties", properties);
	const pptx = await savePptx(tool);
	expect({
		title: pptx.properties["dc:title"],
		subject: pptx.properties["dc:subject"],
		author: pptx.properties["dc:creator"],
		tags: pptx.properties["cp:keywords"],
		categories: pptx.properties["cp:category"],
		comments: pptx.properties["dc:description"],
	}).toEqual(properties);
	expect(slideTexts(tool)).toEqual(texts);
});

test("slides.properties.counts", async () => {
	const values = random("slides.properties.counts");
	const deck = makeDeck(values, { slides: values.int(3, 6) });
	const count = deck.titles.length;
	const others = values.shuffle(numbers(1, count).filter((position) => position !== 2));
	const noted = new Set([2, ...others.slice(0, values.int(0, 2))]);
	const slides = deck.spec.slides.map((slide, index) =>
		noted.has(index + 1) && slide.notes === undefined
			? { ...slide, notes: word(values, deck.titles) }
			: slide,
	);
	const file = {
		name: `${word(values, deck.titles).toLowerCase()}.pptx`,
		bytes: writePptx({ ...deck.spec, slides }),
	};
	const hidden = values.shuffle(numbers(1, count)).slice(0, values.int(1, 2));
	const tool = await openFile(file);
	await selectSlides(tool, ...hidden);
	await tool.run("slide.hide", { on: true });
	expect(tool.state().presentation.statistics).toMatchObject({
		slides: count,
		hiddenSlides: hidden.length,
		notes: noted.size,
	});
	const pptx = await savePptx(tool);
	expect([pptx.properties.Slides, pptx.properties.HiddenSlides, pptx.properties.Notes]).toEqual([
		String(count),
		String(hidden.length),
		String(noted.size),
	]);
});

test("slides.properties.round-trip", async () => {
	const values = random("slides.properties.round-trip");
	const deck = makeDeck(values);
	const title = word(values, deck.titles);
	const tool = await openFile(deck.file);
	await tool.run("file.properties", { title });
	const saved = await tool.save();
	await tool.run("file.new");
	expect((await dialogSettings(tool, "file.properties")).title, "the new presentation's").toBe("");
	await tool.open([saved]);
	expect((await dialogSettings(tool, "file.properties")).title, "the saved file's").toBe(title);
});
