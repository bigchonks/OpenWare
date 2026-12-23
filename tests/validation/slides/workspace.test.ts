import { expect, test } from "vitest";
import {
	expectFrame,
	HARBOR,
	makeDeck,
	newPresentation,
	objectNamed,
	objectNames,
	openFile,
	openFixture,
	paragraphsOf,
	problemAfter,
	random,
	slideAt,
	slideNames,
	textOf,
	themeOf,
	word,
	writePptx,
} from "./support.ts";

test("slides.workspace.new", async () => {
	const tool = await openFixture("deck.pptx");
	await tool.run("file.new");
	const state = tool.state();
	expect(state.slides).toHaveLength(1);
	expect(slideAt(tool, 1).layout).toBe("Title Slide");
	expect(objectNames(slideAt(tool, 1))).toEqual(["Title 1", "Subtitle 2"]);
	const [title, subtitle] = ["Title 1", "Subtitle 2"].map((name) => objectNamed(tool, name, 1));
	expect([title, subtitle].map((object) => object && textOf(object))).toEqual(["", ""]);
	expect(title?.text?.paragraphs[0]?.end.size).toBe(60);
	expect(subtitle?.text?.paragraphs[0]?.end.size).toBe(24);
	expect(state.presentation.size).toEqual({ width: 960, height: 540 });
	expect(themeOf(tool, 1).name).toBe("Openware");
	expect(slideNames(tool)).toEqual(["Slide 1"]);
	expect(state.status).toBe("Slide 1 of 1");
});

test("slides.workspace.open", async () => {
	const deck = makeDeck(random("slides.workspace.open"));
	const tool = await newPresentation();
	await tool.open([deck.file]);
	expect(slideNames(tool)).toEqual(deck.titles);
	expect(tool.state().current).toBe(1);
	expect(tool.state().selection.objects).toEqual([]);
	expect(tool.state().status).toBe("Slide 1 of 3");
	expect(objectNames(slideAt(tool, 3))).toEqual([
		"Title 1",
		...deck.shapes.map((shape) => shape.name),
	]);
	for (const shape of deck.shapes) expectFrame(objectNamed(tool, shape.name, 3), shape);
});

test("slides.workspace.panes", async () => {
	const deck = makeDeck(random("slides.workspace.panes"));
	const tool = await openFile(deck.file);
	await tool.run("slide.select", { slide: 2 });
	expect(tool.state().selection.slides).toEqual([2]);
	expect(tool.state().current).toBe(2);
	expect(tool.state().status).toBe("Slide 2 of 3");
	expect(textOf(objectNamed(tool, "Title 1"))).toBe(deck.titles[1]);
	const content = objectNamed(tool, "Content Placeholder 2");
	expect(paragraphsOf(content)).toEqual(deck.points);
	expect(content.text?.paragraphs.map((paragraph) => paragraph.level)).toEqual([1, 1, 1]);
});

test("slides.workspace.other-theme", async () => {
	const values = random("slides.workspace.other-theme");
	const first = word(values);
	const titles = [first, word(values, [first])];
	const bytes = writePptx({
		theme: HARBOR,
		slides: titles.map((title) => ({ layout: "Title and Content", text: [[title], []] })),
	});
	const tool = await newPresentation();
	await tool.open([{ name: `${word(values, titles).toLowerCase()}.pptx`, bytes }]);
	expect(themeOf(tool, 1).name).toBe("Harbor");
	expect(themeOf(tool, 2).name).toBe("Harbor");
	expect(tool.state().slides.map((slide) => slide.layout)).toEqual([
		"Title and Content",
		"Title and Content",
	]);
	expect(slideNames(tool)).toEqual(titles);
	expect(tool.state().current).toBe(1);
	expect(tool.state().status).toBe("Slide 1 of 2");
});

test("slides.workspace.invalid", async () => {
	const values = random("slides.workspace.invalid");
	const deck = makeDeck(values);
	const notes = {
		name: `${word(values, deck.titles).toLowerCase()}.txt`,
		bytes: new TextEncoder().encode(`${word(values)} ${word(values)}, not a presentation.\n`),
	};
	const tool = await openFile(deck.file);
	const problem = await problemAfter(tool, () => tool.open([notes]));
	expect(problem).toContain(notes.name);
	expect(slideNames(tool)).toEqual(deck.titles);
	expect(tool.state().current).toBe(1);
});

test("slides.workspace.ask", async () => {
	const deck = makeDeck(random("slides.workspace.ask"));
	const tool = await openFile(deck.file);
	await tool.run("slide.new");
	expect(tool.state().slides).toHaveLength(4);
	await expect(tool.run("file.new")).rejects.toThrow();
	await tool.run("file.new", { unsaved: "cancel" }).catch(() => undefined);
	expect(tool.state().slides).toHaveLength(4);
	expect(slideNames(tool).filter((name) => deck.titles.includes(name))).toEqual(deck.titles);
	await tool.run("file.new", { unsaved: "discard" });
	expect(tool.state().slides).toHaveLength(1);
	expect(slideAt(tool, 1).layout).toBe("Title Slide");
	expect(slideAt(tool, 1).objects.map(textOf)).toEqual(["", ""]);
});
