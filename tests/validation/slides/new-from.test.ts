import { expect, test } from "vitest";
import {
	HARBOR,
	makeDeck,
	newPresentation,
	objectNames,
	openFile,
	problemAfter,
	random,
	savePptx,
	slideAt,
	slideNames,
	textOf,
	themeOf,
	word,
	writePptx,
} from "./support.ts";

const CONTENT_TYPE = "application/vnd.openxmlformats-officedocument.presentationml";

/** Slate's Variant 3, as Design > Variants gives it: Slate's accents moved along one place. */
const SLATE_VARIANT_3 = {
	accent1: "#0284C7",
	accent2: "#D97706",
	accent3: "#059669",
	accent4: "#DC2626",
	accent5: "#7C3AED",
	accent6: "#475569",
};

test("slides.new-from.theme", async () => {
	const tool = await openFile(makeDeck(random("slides.new-from.theme")).file);
	await tool.run("file.new-from-theme", { theme: "Harbor" });
	expect(tool.state().slides).toHaveLength(1);
	expect(slideAt(tool, 1).layout).toBe("Title Slide");
	expect(objectNames(slideAt(tool, 1))).toEqual(["Title 1", "Subtitle 2"]);
	expect(slideAt(tool, 1).objects.map(textOf)).toEqual(["", ""]);
	expect(tool.state().presentation.size).toEqual({ width: 960, height: 540 });
	expect(themeOf(tool, 1).name).toBe("Harbor");
	expect(themeOf(tool, 1).colours).toMatchObject(HARBOR.colours);
	expect(tool.state().presentation.name).toBe("Presentation1");
});

test("slides.new-from.variant", async () => {
	const tool = await newPresentation();
	await tool.run("file.new-from-theme", { theme: "Slate", variant: 3 });
	expect(themeOf(tool, 1).name).toBe("Slate");
	expect(themeOf(tool, 1).colours).toMatchObject(SLATE_VARIANT_3);
	const pptx = await savePptx(tool);
	expect(pptx.masters.map((master) => master.theme.name)).toEqual(["Slate"]);
});

test("slides.new-from.template", async () => {
	const values = random("slides.new-from.template");
	const title = `${word(values)} ${word(values).toLowerCase()}`;
	const template = {
		name: `${word(values).toLowerCase()}.potx`,
		bytes: writePptx({
			theme: HARBOR,
			kind: "potx",
			slides: [{ layout: "Title Slide", text: [[title], []] }],
		}),
	};
	const tool = await newPresentation();
	await tool.run("file.new-from-template", { files: [template] });
	expect(slideNames(tool)).toEqual([title]);
	expect(slideAt(tool, 1).layout).toBe("Title Slide");
	expect(themeOf(tool, 1).name).toBe("Harbor");
	// A new presentation's name, as file.new gives it, not the template's.
	expect(tool.state().presentation.name).toMatch(/^Presentation\d+$/);
	const pptx = await savePptx(tool);
	expect(pptx.mainType).toBe(`${CONTENT_TYPE}.presentation.main+xml`);
});

test("slides.new-from.invalid", async () => {
	const values = random("slides.new-from.invalid");
	const deck = makeDeck(values);
	const notes = {
		name: `${word(values, deck.titles).toLowerCase()}.txt`,
		bytes: new TextEncoder().encode(`${word(values)} ${word(values)}, not a presentation.\n`),
	};
	const tool = await openFile(deck.file);
	const problem = await problemAfter(tool, () =>
		tool.run("file.new-from-template", { files: [notes] }),
	);
	expect(problem).toContain(notes.name);
	expect(slideNames(tool)).toEqual(deck.titles);
	expect(tool.state().presentation.name).toBe(deck.file.name);
});

test("slides.new-from.ask", async () => {
	const deck = makeDeck(random("slides.new-from.ask"));
	const tool = await openFile(deck.file);
	await tool.run("slide.new");
	await tool
		.run("file.new-from-theme", { theme: "Harbor", unsaved: "cancel" })
		.catch(() => undefined);
	expect(tool.state().slides).toHaveLength(4);
	for (const position of [1, 2, 3, 4]) expect(themeOf(tool, position).name).toBe("Openware");
	await tool.run("file.new-from-theme", { theme: "Harbor", unsaved: "discard" });
	expect(tool.state().slides).toHaveLength(1);
	expect(themeOf(tool, 1).name).toBe("Harbor");
});
