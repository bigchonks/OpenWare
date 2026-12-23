import { expect, test } from "vitest";
import {
	makeDeck,
	newPresentation,
	objectNamed,
	objectNames,
	openFile,
	random,
	savePptx,
	selectSlides,
	slideAt,
	slideNames,
	textOf,
} from "./support.ts";

test("slides.slides.new-after-title", async () => {
	const tool = await newPresentation();
	await tool.run("slide.new");
	expect(tool.state().slides).toHaveLength(2);
	expect(slideAt(tool, 2).layout).toBe("Title and Content");
	expect(objectNames(slideAt(tool, 2))).toEqual(["Title 1", "Content Placeholder 2"]);
	expect(slideAt(tool, 2).objects.map(textOf)).toEqual(["", ""]);
	expect(tool.state().current).toBe(2);
	expect(tool.state().selection.slides).toEqual([2]);
	expect(tool.state().status).toBe("Slide 2 of 2");
});

test("slides.slides.new-layout", async () => {
	const deck = makeDeck(random("slides.slides.new-layout"));
	const [first, second, third] = deck.titles;
	const tool = await openFile(deck.file);
	await tool.run("slide.select", { slide: 3 });
	await tool.run("slide.new");
	expect(tool.state().slides).toHaveLength(4);
	expect(slideAt(tool, 4).layout).toBe("Title Only");
	await tool.run("slide.select", { slide: 1 });
	await tool.run("slide.new", { layout: "Blank" });
	expect(slideAt(tool, 2).layout).toBe("Blank");
	expect(slideAt(tool, 2).objects).toEqual([]);
	expect(slideNames(tool).filter((_, index) => index !== 1 && index !== 4)).toEqual([
		first,
		second,
		third,
	]);
	expect(slideAt(tool, 5).layout).toBe("Title Only");
	expect(tool.state().status).toBe("Slide 2 of 5");
});

test("slides.slides.duplicate", async () => {
	const deck = makeDeck(random("slides.slides.duplicate"));
	const tool = await openFile(deck.file);
	await tool.run("slide.select", { slide: 1 });
	await tool.run("slide.duplicate");
	expect(tool.state().slides).toHaveLength(4);
	expect(slideAt(tool, 2).layout).toBe("Title Slide");
	expect(textOf(objectNamed(tool, "Title 1", 2))).toBe(deck.titles[0]);
	expect(textOf(objectNamed(tool, "Subtitle 2", 2))).toBe(deck.subtitle);
	expect(tool.state().current).toBe(2);
	expect(tool.state().selection.slides).toEqual([2]);
	expect(slideNames(tool)[2]).toBe(deck.titles[1]);
});

test("slides.slides.delete", async () => {
	const deck = makeDeck(random("slides.slides.delete"));
	const tool = await openFile(deck.file);
	await selectSlides(tool, 2, 3);
	await tool.run("slide.delete");
	expect(slideNames(tool)).toEqual([deck.titles[0]]);
	expect(tool.state().current).toBe(1);
	await tool.run("slide.delete");
	const { slides, presentation } = tool.state();
	expect(slides).toEqual([]);
	expect(presentation.masters.map((master) => master.theme.name)).toEqual(["Openware"]);
	expect(presentation.size).toEqual({ width: 960, height: 540 });
});

test("slides.slides.hide", async () => {
	const values = random("slides.slides.hide");
	const deck = makeDeck(values);
	const position = values.int(1, 3);
	const tool = await openFile(deck.file);
	await tool.run("slide.select", { slide: position });
	await tool.run("slide.hide");
	expect(tool.state().slides.map((slide) => slide.hidden)).toEqual(
		[1, 2, 3].map((each) => each === position),
	);
	const pptx = await savePptx(tool);
	expect(pptx.slides[position - 1]?.xml.attributes.show).toBe("0");
	await tool.run("slide.hide");
	expect(slideAt(tool, position).hidden).toBe(false);
});

test("slides.slides.move", async () => {
	const deck = makeDeck(random("slides.slides.move"));
	const [first, second, third] = deck.titles;
	const tool = await openFile(deck.file);
	await tool.run("slide.select", { slide: 3 });
	await tool.run("slide.move-up");
	expect(slideNames(tool)).toEqual([first, third, second]);
	await tool.run("slide.move-to-start");
	expect(slideNames(tool)).toEqual([third, first, second]);
	// Dragging a thumbnail that is not selected selects it first.
	await tool.run("slide.select", { slide: 3 });
	await tool.run("slide.move", { to: 1, copy: true });
	expect(slideNames(tool)).toEqual([second, third, first, second]);
	expect(tool.state().selection.slides).toEqual([1]);
});
