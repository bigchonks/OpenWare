import { expect, test } from "vitest";
import {
	expectFrame,
	makeDeck,
	objectNamed,
	openFile,
	paragraphsOf,
	random,
	savePptx,
	selectObjects,
	slideAt,
	textOf,
	word,
} from "./support.ts";
import {
	arrowShapes,
	blankWithSmartArt,
	firstParagraph,
	lineShapes,
	smartartOf,
	words,
} from "./support-tables.ts";

const GRAPHIC = { left: 160, top: 90, width: 640, height: 360 };

test("slides.smartart-convert.from-text", async () => {
	const values = random("slides.smartart-convert.from-text");
	const deck = makeDeck(values);
	const [box, ...others] = deck.shapes;
	if (box === undefined) throw new Error("The deck has a shape");
	const added = words(values, 2, [
		...deck.titles,
		...deck.shapes.map((shape) => shape.name),
		box.text,
	]);
	const tool = await openFile(deck.file);
	await selectObjects(tool, 3, box.name);
	await tool.run("text.edit");
	await tool.run("text.type", { text: added.map((text) => `\n${text}`).join("") });
	await tool.run("select.none");
	const kept = ["Title 1", ...others.map((shape) => shape.name)].map((name) =>
		objectNamed(tool, name, 3),
	);
	await tool.run("smartart.convert-from-text", { layout: "Vertical Bullet List" });
	const objects = slideAt(tool, 3).objects;
	expect(objects.map((object) => object.name)).not.toContain(box.name);
	const graphics = objects.filter((object) => object.kind === "smartart");
	expect(graphics).toHaveLength(1);
	const [graphic] = graphics;
	expectFrame(graphic ?? GRAPHIC, box);
	expect(graphic?.smartart?.layout).toBe("Vertical Bullet List");
	expect(lineShapes(smartartOf(tool, graphic?.name)).map(firstParagraph)).toEqual([
		box.text,
		...added,
	]);
	for (const object of kept) expect(objectNamed(tool, object.name, 3)).toEqual(object);
});

test("slides.smartart-convert.to-text", async () => {
	const texts = words(random("slides.smartart-convert.to-text"), 3);
	const tool = await blankWithSmartArt("Basic Process", texts);
	await tool.run("smartart.convert-to-text");
	const objects = slideAt(tool, 1).objects;
	expect(objects.filter((object) => object.kind === "smartart")).toEqual([]);
	const boxes = objects.filter((object) => object.kind === "text-box");
	expect(boxes).toHaveLength(1);
	const [box] = boxes;
	if (box === undefined) return;
	expectFrame(box, GRAPHIC);
	expect(paragraphsOf(box)).toEqual(texts);
	expect(box.text?.paragraphs.map((paragraph) => paragraph.level)).toEqual([1, 1, 1]);
});

test("slides.smartart-convert.to-shapes", async () => {
	const texts = words(random("slides.smartart-convert.to-shapes"), 3);
	const tool = await blankWithSmartArt("Basic Process", texts);
	const graphic = smartartOf(tool);
	await tool.run("smartart.convert-to-shapes");
	const objects = slideAt(tool, 1).objects;
	expect(objects.map((object) => object.kind)).toEqual(["group"]);
	const children = objects[0]?.children ?? [];
	expect(children).toHaveLength(5);
	for (const shape of lineShapes(graphic)) {
		const child = children.find((each) => textOf(each) === firstParagraph(shape));
		expect(child, firstParagraph(shape)).toBeDefined();
		expectFrame(child ?? GRAPHIC, shape);
		expect(child?.fill.colour?.hex).toBe(shape.fill.colour?.hex);
	}
	const arrows = children
		.filter((child) => textOf(child) === "")
		.sort((one, other) => one.left - other.left);
	const drawn = arrowShapes(graphic).sort((one, other) => one.left - other.left);
	expect(arrows).toHaveLength(2);
	drawn.forEach((arrow, index) => {
		expectFrame(arrows[index] ?? GRAPHIC, arrow);
	});
	const pptx = await savePptx(tool);
	expect(pptx.slides[0]?.shapes.map((shape) => shape.element)).toEqual(["p:grpSp"]);
	expect(pptx.paths.filter((path) => path.startsWith("ppt/diagrams/"))).toEqual([]);
	const related = pptx.relationships(pptx.slides[0]?.path ?? "");
	expect(related.filter((each) => /diagram/i.test(each.type))).toEqual([]);
});

test("slides.smartart-convert.disabled", async () => {
	const values = random("slides.smartart-convert.disabled");
	const deck = makeDeck(values);
	const name = deck.shapes[0]?.name ?? word(values);
	const tool = await openFile(deck.file);
	await tool.run("slide.select", { slide: 3 });
	expect(tool.state().disabled).toContain("smartart.convert-from-text");
	await selectObjects(tool, 3, name);
	const { disabled } = tool.state();
	expect(disabled).not.toContain("smartart.convert-from-text");
	expect(disabled).toEqual(
		expect.arrayContaining(["smartart.convert-to-text", "smartart.convert-to-shapes"]),
	);
});
