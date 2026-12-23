import { expect, test } from "vitest";
import {
	makeDeck,
	objectNamed,
	objectNames,
	openFile,
	openFixture,
	problemAfter,
	random,
	savePptx,
	selectObjects,
	shapeNamed,
	slideAt,
	word,
} from "./support.ts";
import { drawPair, paneNames, shapesOf } from "./support-arrange.ts";

test("slides.selection-pane.list", async () => {
	const values = random("slides.selection-pane.list");
	const deck = makeDeck(values, { shapes: values.int(2, 4) });
	const [box] = shapesOf(deck, 1);
	if (box === undefined) throw new Error("The deck has a shape");
	const tool = await openFile(deck.file);
	await selectObjects(tool, 3, box.name);
	await tool.run("arrange.selection-pane");
	expect(tool.state().taskPane).toBe("Selection");
	const fromFront = ["Title 1", ...deck.shapes.map((shape) => shape.name)].reverse();
	expect(tool.state().selectionPane.map(({ name, depth }) => ({ name, depth }))).toEqual(
		fromFront.map((name) => ({ name, depth: 0 })),
	);
	expect(tool.state().selection.objects).toEqual([box.name]);
	await tool.run("arrange.selection-pane");
	expect(tool.state().taskPane).not.toBe("Selection");
});

test("slides.selection-pane.rename", async () => {
	const values = random("slides.selection-pane.rename");
	const deck = makeDeck(values);
	const [box, circle] = shapesOf(deck, 2);
	if (box === undefined || circle === undefined) throw new Error("The deck has two shapes");
	const renamed = word(values, [...deck.titles, ...deck.shapes.map((shape) => shape.name)]);
	const tool = await openFile(deck.file);
	await selectObjects(tool, 3);
	await tool.run("arrange.selection-pane", { on: true });
	await tool.run("object.rename", { object: box.name, name: renamed });
	expect(paneNames(tool)).toEqual([circle.name, renamed, "Title 1"]);
	const saved = (await savePptx(tool)).slides[2];
	if (saved === undefined) throw new Error("The saved presentation has no slide 3");
	expect(saved.shapes.map((shape) => shape.name)).toEqual(["Title 1", renamed, circle.name]);
	const problem = await problemAfter(tool, () =>
		tool.run("object.rename", { object: renamed, name: circle.name }),
	);
	expect(problem).not.toBe("");
	expect(objectNames(slideAt(tool, 3))).toEqual(["Title 1", renamed, circle.name]);
	expect(paneNames(tool)).toEqual([circle.name, renamed, "Title 1"]);
});

test("slides.selection-pane.hide", async () => {
	const deck = makeDeck(random("slides.selection-pane.hide"));
	const [box, circle] = shapesOf(deck, 2);
	if (box === undefined || circle === undefined) throw new Error("The deck has two shapes");
	const names = ["Title 1", box.name, circle.name];
	const tool = await openFile(deck.file);
	const hidden = () => names.map((name) => objectNamed(tool, name).hidden);
	await selectObjects(tool, 3);
	await tool.run("arrange.selection-pane", { on: true });
	await tool.run("object.visible", { object: circle.name, on: false });
	const saved = (await savePptx(tool)).slides[2];
	expect(names.map((name) => (saved ? shapeNamed(saved, name).hidden : null))).toEqual([
		false,
		false,
		true,
	]);
	expect(paneNames(tool)).toContain(circle.name);
	await tool.run("object.hide-all");
	expect(hidden()).toEqual([true, true, true]);
	await tool.run("object.show-all");
	expect(hidden()).toEqual([false, false, false]);
});

test("slides.selection-pane.reorder", async () => {
	const values = random("slides.selection-pane.reorder");
	const deck = makeDeck(values, { shapes: values.int(2, 4) });
	const list = ["Title 1", ...deck.shapes.map((shape) => shape.name)].reverse();
	const from = values.int(0, list.length - 1);
	const to = values.pick(list.map((_, place) => place).filter((place) => place !== from));
	const object = list[from] ?? "";
	const reordered = list.filter((name) => name !== object);
	reordered.splice(to, 0, object);
	const tool = await openFile(deck.file);
	await selectObjects(tool, 3);
	await tool.run("arrange.selection-pane", { on: true });
	await tool.run("object.reorder", { object, to: to + 1 });
	expect(paneNames(tool)).toEqual(reordered);
	const saved = (await savePptx(tool)).slides[2];
	expect(saved?.shapes.map((shape) => shape.name)).toEqual([...reordered].reverse());
});

test("slides.selection-pane.groups", async () => {
	const values = random("slides.selection-pane.groups");
	const tool = await openFixture("blank.pptx");
	const [rectangle, oval] = await drawPair(tool, values);
	await tool.run("object.select", { objects: [rectangle, oval] });
	await tool.run("arrange.group");
	await tool.run("arrange.selection-pane", { on: true });
	await tool.run("object.visible", { object: "Group 3", on: false });
	expect(tool.state().selectionPane.map(({ name, depth }) => ({ name, depth }))).toEqual([
		{ name: "Group 3", depth: 0 },
		{ name: oval, depth: 1 },
		{ name: rectangle, depth: 1 },
	]);
	const saved = (await savePptx(tool)).slides[0];
	expect(saved?.shapes.map((shape) => [shape.name, shape.hidden])).toEqual([["Group 3", true]]);
});
