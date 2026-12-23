import { expect, test } from "vitest";
import {
	expectFrame,
	makeDeck,
	objectNamed,
	objectNames,
	openFile,
	random,
	selectObjects,
	slideAt,
	slideNames,
	textOf,
} from "./support.ts";
import { addedNames, boxAndCircle, STEP } from "./support-review.ts";

test("slides.clipboard.duplicate", async () => {
	const deck = makeDeck(random("slides.clipboard.duplicate"));
	const [box] = boxAndCircle(deck);
	const original = ["Title 1", ...deck.shapes.map((shape) => shape.name)];
	const tool = await openFile(deck.file);
	await selectObjects(tool, 3, box.name);
	await tool.run("edit.duplicate");
	await tool.run("edit.duplicate");
	const copies = addedNames(tool, 3, original)
		.map((name) => objectNamed(tool, name, 3))
		.sort((a, b) => a.left - b.left);
	expect(copies).toHaveLength(2);
	copies.forEach((copy, index) => {
		const offset = (index + 1) * STEP;
		expect(copy.name).toMatch(/^Rectangle \d+$/);
		expectFrame(copy, { ...box, left: box.left + offset, top: box.top + offset });
		expect(copy.fill.colour?.theme).toBe("Accent 1");
		expect(textOf(copy)).toBe(box.text);
	});
	expect(tool.state().selection.objects).toEqual([copies[1]?.name]);
});

test("slides.clipboard.copy-paste", async () => {
	const deck = makeDeck(random("slides.clipboard.copy-paste"));
	const [box] = boxAndCircle(deck);
	const original = ["Title 1", ...deck.shapes.map((shape) => shape.name)];
	const tool = await openFile(deck.file);
	await selectObjects(tool, 3, box.name);
	await tool.run("edit.copy");
	await tool.run("edit.paste");
	const [copy] = addedNames(tool, 3, original);
	expect(addedNames(tool, 3, original)).toHaveLength(1);
	expectFrame(objectNamed(tool, copy ?? "", 3), {
		...box,
		left: box.left + STEP,
		top: box.top + STEP,
	});
	await tool.run("slide.select", { slide: 2 });
	await tool.run("edit.paste");
	const pasted = objectNamed(tool, box.name, 2);
	expectFrame(pasted, box);
	expect(textOf(pasted)).toBe(box.text);
	expect(tool.state().selection.objects).toEqual([box.name]);
});

test("slides.clipboard.cut", async () => {
	const deck = makeDeck(random("slides.clipboard.cut"));
	const [box, circle] = boxAndCircle(deck);
	const tool = await openFile(deck.file);
	await selectObjects(tool, 3, box.name);
	await tool.run("edit.cut");
	await tool.run("slide.select", { slide: 1 });
	await tool.run("edit.paste");
	expect(objectNames(slideAt(tool, 3))).toEqual(["Title 1", circle.name]);
	const moved = objectNamed(tool, box.name, 1);
	expectFrame(moved, box);
	expect(moved.fill.colour?.theme).toBe("Accent 1");
	expect(textOf(moved)).toBe(box.text);
});

test("slides.clipboard.slides", async () => {
	const deck = makeDeck(random("slides.clipboard.slides"));
	const [first, second, third] = deck.titles;
	const tool = await openFile(deck.file);
	await tool.run("slide.select", { slide: 1 });
	await tool.run("edit.copy");
	await tool.run("slide.select", { slide: 3 });
	await tool.run("edit.paste");
	await tool.run("slide.select", { slide: 2 });
	await tool.run("edit.cut");
	await tool.run("slide.select", { slide: 3 });
	await tool.run("edit.paste");
	expect(slideNames(tool)).toEqual([first, third, first, second]);
	expect(slideAt(tool, 3).layout).toBe("Title Slide");
	expect(slideAt(tool, 4).notes).toBe(deck.notes);
});

test("slides.clipboard.text", async () => {
	const deck = makeDeck(random("slides.clipboard.text"));
	const [box] = boxAndCircle(deck);
	const before = ["Title 1", ...deck.shapes.map((shape) => shape.name)];
	const tool = await openFile(deck.file);
	await selectObjects(tool, 3, box.name);
	await tool.run("text.edit", { object: box.name });
	await tool.run("text.select", { start: 0, end: box.text.length });
	await tool.run("edit.copy");
	await tool.run("text.edit", { object: "Title 1" });
	await tool.run("edit.paste");
	expect(textOf(objectNamed(tool, "Title 1", 3))).toBe(`${deck.titles[2]}${box.text}`);
	expect(textOf(objectNamed(tool, box.name, 3))).toBe(box.text);
	expect(objectNames(slideAt(tool, 3))).toEqual(before);
});

test("slides.clipboard.delete", async () => {
	const deck = makeDeck(random("slides.clipboard.delete"));
	const [box] = boxAndCircle(deck);
	const tool = await openFile(deck.file);
	await selectObjects(tool, 3, box.name);
	await tool.run("edit.delete");
	expect(objectNames(slideAt(tool, 3))).not.toContain(box.name);
	await tool.run("object.select", { objects: ["Title 1"] });
	await tool.run("edit.delete");
	const title = objectNamed(tool, "Title 1", 3);
	expect(textOf(title)).toBe("");
	expect(title.prompt).toBe("Click to add title");
	await tool.run("edit.delete");
	expect(objectNames(slideAt(tool, 3))).not.toContain("Title 1");
	await tool.run("select.none");
	expect(tool.state().disabled).toEqual(
		expect.arrayContaining(["edit.cut", "edit.copy", "edit.duplicate", "edit.delete"]),
	);
});
