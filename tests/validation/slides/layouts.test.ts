import { expect, test } from "vitest";
import {
	expectFrame,
	type MadeDeck,
	makeDeck,
	newPresentation,
	objectNamed,
	openFile,
	paragraphsOf,
	placeholderFrame,
	random,
	type Slides,
	selectObjects,
	selectSlides,
	slideAt,
	textOf,
	word,
	writePptx,
} from "./support.ts";

/** A frame in points from placeholderFrame's left, top, width and height. */
const frame = ([left, top, width, height]: readonly number[]) => ({
	left: left ?? 0,
	top: top ?? 0,
	width: width ?? 0,
	height: height ?? 0,
});

/** Expects slide 3's shapes, after its title, where the deck put them. */
function expectShapesStay(tool: Slides, deck: MadeDeck): void {
	for (const shape of deck.shapes) expectFrame(objectNamed(tool, shape.name, 3), shape);
}

test("slides.layouts.blank", async () => {
	const tool = await newPresentation();
	await tool.run("slide.layout", { layout: "Blank" });
	expect(slideAt(tool, 1).layout).toBe("Blank");
	expect(slideAt(tool, 1).objects).toEqual([]);
});

test("slides.layouts.keep-content", async () => {
	const deck = makeDeck(random("slides.layouts.keep-content"));
	const tool = await openFile(deck.file);
	await tool.run("slide.select", { slide: 2 });
	const content = objectNamed(tool, "Content Placeholder 2");
	await tool.run("slide.layout", { layout: "Title Only" });
	expect(slideAt(tool, 2).layout).toBe("Title Only");
	const title = objectNamed(tool, "Title 1", 2);
	expect(textOf(title)).toBe(deck.titles[1]);
	expectFrame(title, frame(placeholderFrame("Title Only", 0)));
	const kept = objectNamed(tool, "Content Placeholder 2", 2);
	expect(paragraphsOf(kept)).toEqual(deck.points);
	expectFrame(kept, content);
});

test("slides.layouts.two-content", async () => {
	const deck = makeDeck(random("slides.layouts.two-content"));
	const tool = await openFile(deck.file);
	await tool.run("slide.select", { slide: 2 });
	await tool.run("slide.layout", { layout: "Two Content" });
	expect(slideAt(tool, 2).layout).toBe("Two Content");
	expect(textOf(objectNamed(tool, "Title 1", 2))).toBe(deck.titles[1]);
	const contents = slideAt(tool, 2).objects.filter((object) => object.placeholder === "obj");
	expect(contents).toHaveLength(2);
	const filled = contents.filter((object) => textOf(object) !== "");
	const empty = contents.filter((object) => textOf(object) === "");
	expect(filled.map(paragraphsOf)).toEqual([deck.points]);
	expect(empty).toHaveLength(1);
	for (const left of filled) expectFrame(left, frame(placeholderFrame("Two Content", 1)));
	for (const right of empty) expectFrame(right, frame(placeholderFrame("Two Content", 2)));
});

test("slides.layouts.several", async () => {
	const deck = makeDeck(random("slides.layouts.several"));
	const tool = await openFile(deck.file);
	const subtitle = objectNamed(tool, "Subtitle 2", 1);
	await selectSlides(tool, 1, 3);
	await tool.run("slide.layout", { layout: "Title Only" });
	expect([slideAt(tool, 1).layout, slideAt(tool, 3).layout]).toEqual(["Title Only", "Title Only"]);
	expect(textOf(objectNamed(tool, "Title 1", 1))).toBe(deck.titles[0]);
	const kept = objectNamed(tool, "Subtitle 2", 1);
	expect(textOf(kept)).toBe(deck.subtitle);
	expectFrame(kept, subtitle);
	expectShapesStay(tool, deck);
});

test("slides.layouts.reset", async () => {
	const values = random("slides.layouts.reset");
	const deck = makeDeck(values);
	const title = frame(placeholderFrame("Title Only", 0));
	const [left, top] = [values.int(5, 60), values.int(35, 120)];
	const [x, y] = [title.left + title.width / 2, title.top + title.height / 2];
	const tool = await openFile(deck.file);
	await selectObjects(tool, 3, "Title 1");
	// Alt keeps smart guides from snapping the title as it is dragged.
	await tool.run("object.drag", {
		x,
		y,
		toX: x + left - title.left,
		toY: y + top - title.top,
		alt: true,
	});
	expectFrame(objectNamed(tool, "Title 1", 3), { ...title, left, top });
	await tool.run("slide.reset");
	const reset = objectNamed(tool, "Title 1", 3);
	expectFrame(reset, title);
	expect(textOf(reset)).toBe(deck.titles[2]);
	expectShapesStay(tool, deck);
});

test("slides.layouts.reset-deleted", async () => {
	const values = random("slides.layouts.reset-deleted");
	const deck = makeDeck(values);
	// Slide 3 written without its title placeholder, as deleting Title 1 leaves it.
	const slides = deck.spec.slides.map((slide, index) =>
		index === 2 ? { ...slide, text: [null] } : slide,
	);
	const file = {
		name: `${word(values, deck.titles).toLowerCase()}.pptx`,
		bytes: writePptx({ ...deck.spec, slides }),
	};
	const tool = await openFile(file);
	await tool.run("slide.select", { slide: 3 });
	expect(slideAt(tool, 3).objects.filter((object) => object.placeholder === "title")).toEqual([]);
	await tool.run("slide.reset");
	const titles = slideAt(tool, 3).objects.filter((object) => object.placeholder === "title");
	expect(titles).toHaveLength(1);
	for (const title of titles) {
		expect(textOf(title)).toBe("");
		expectFrame(title, frame(placeholderFrame("Title Only", 0)));
	}
	expectShapesStay(tool, deck);
});
