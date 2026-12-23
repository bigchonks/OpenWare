import { expect, test } from "vitest";
import {
	expectFrame,
	fixture,
	makeDeck,
	objectNamed,
	objectNames,
	openFile,
	openFixture,
	random,
	selectObjects,
	slideAt,
	textOf,
} from "./support.ts";
import { addedNames, boxAndCircle, STEP } from "./support-review.ts";

test("slides.undo.insert", async () => {
	const values = random("slides.undo.insert");
	const [x, y] = [values.int(40, 400), values.int(40, 250)];
	const [toX, toY] = [x + values.int(60, 400), y + values.int(40, 250)];
	const tool = await openFixture("blank.pptx");
	await tool.run("shape.choose", { shape: "Rectangle" });
	await tool.run("shape.draw", { x, y, toX, toY });
	const [drawn] = slideAt(tool, 1).objects;
	if (drawn === undefined) throw new Error("The rectangle was not drawn");
	await tool.run("edit.undo");
	expect(slideAt(tool, 1).objects).toEqual([]);
	await tool.run("edit.redo");
	expect(objectNames(slideAt(tool, 1))).toEqual([drawn.name]);
	expectFrame(objectNamed(tool, drawn.name, 1), {
		left: x,
		top: y,
		width: toX - x,
		height: toY - y,
	});
});

test("slides.undo.names", async () => {
	const deck = makeDeck(random("slides.undo.names"));
	const [box] = boxAndCircle(deck);
	const tool = await openFile(deck.file);
	await selectObjects(tool, 3, box.name);
	await tool.run("edit.duplicate");
	expect(tool.state().history.undoItem).toBe("Undo Duplicate");
	await tool.run("edit.undo");
	expect(objectNames(slideAt(tool, 3))).toEqual(["Title 1", ...deck.shapes.map((s) => s.name)]);
	expect(tool.state().history.redoItem).toBe("Redo Duplicate");
});

test("slides.undo.goes-to-slide", async () => {
	const deck = makeDeck(random("slides.undo.goes-to-slide"));
	const [box] = boxAndCircle(deck);
	const original = ["Title 1", ...deck.shapes.map((shape) => shape.name)];
	const tool = await openFile(deck.file);
	await selectObjects(tool, 3, box.name);
	await tool.run("edit.duplicate");
	expect(addedNames(tool, 3, original)).toHaveLength(1);
	await tool.run("slide.select", { slide: 1 });
	await tool.run("edit.undo");
	expect(objectNames(slideAt(tool, 3))).toEqual(original);
	expect(tool.state().current).toBe(3);
});

test("slides.undo.list", async () => {
	const deck = makeDeck(random("slides.undo.list"));
	const [box, circle] = boxAndCircle(deck);
	const original = ["Title 1", ...deck.shapes.map((shape) => shape.name)];
	const tool = await openFile(deck.file);
	await selectObjects(tool, 3, box.name);
	await tool.run("edit.duplicate");
	const [copy] = addedNames(tool, 3, original);
	await tool.run("object.select", { objects: [circle.name] });
	await tool.run("edit.delete");
	expect(tool.state().history.undo).toEqual(["Delete", "Duplicate"]);
	await tool.run("edit.undo-to", { step: 2 });
	expect(objectNames(slideAt(tool, 3))).toEqual(original);
	await tool.run("edit.redo");
	expect(objectNames(slideAt(tool, 3))).toEqual([...original, copy]);
});

test("slides.undo.repeat", async () => {
	const deck = makeDeck(random("slides.undo.repeat"));
	const [box] = boxAndCircle(deck);
	const tool = await openFile(deck.file);
	await selectObjects(tool, 3, box.name);
	await tool.run("edit.duplicate");
	await tool.run("edit.redo");
	await tool.run("edit.redo");
	const holding = slideAt(tool, 3)
		.objects.filter((object) => object.kind === "shape" && textOf(object) === box.text)
		.sort((a, b) => a.left - b.left);
	expect(holding).toHaveLength(4);
	holding.forEach((object, index) => {
		const offset = index * STEP;
		expectFrame(object, { ...box, left: box.left + offset, top: box.top + offset });
	});
});

test("slides.undo.empty", async () => {
	const deck = makeDeck(random("slides.undo.empty"));
	const [box] = boxAndCircle(deck);
	const tool = await openFile(deck.file);
	const slides = tool.state().slides;
	expect(tool.state().disabled).toEqual(expect.arrayContaining(["edit.undo", "edit.redo"]));
	await tool.run("edit.undo").catch(() => undefined);
	await tool.run("edit.redo").catch(() => undefined);
	expect(tool.state().slides).toEqual(slides);
	await selectObjects(tool, 3, box.name);
	await tool.run("edit.duplicate");
	expect(tool.state().disabled).not.toContain("edit.undo");
	await tool.open([fixture("blank.pptx")]);
	expect(objectNames(slideAt(tool, 1))).toEqual([]);
	expect(tool.state().disabled).toEqual(expect.arrayContaining(["edit.undo", "edit.redo"]));
});
