import { expect, test } from "vitest";
import {
	expectFrame,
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
import {
	boundsOf,
	boxAndCircle,
	centre,
	drawOverlap,
	expectOneFrame,
	type Frame,
	insideShape,
	type Overlap,
	overlap,
	savedShape,
	savedSlide,
} from "./support-shapes.ts";

const MERGES = [
	"shape.merge-union",
	"shape.merge-combine",
	"shape.merge-fragment",
	"shape.merge-intersect",
	"shape.merge-subtract",
];

/** The frame holding both of `shapes`. */
function both(shapes: Overlap): Frame {
	const { rectangle, oval } = shapes;
	return boundsOf([
		[rectangle.left, rectangle.top],
		[oval.left + oval.width, oval.top + oval.height],
	]);
}

/** Draws `shapes` on blank.pptx, runs `merge` and returns the one object it leaves, failing when there is not exactly one. */
async function mergedOne(shapes: Overlap, merge: string) {
	const tool = await openFixture("blank.pptx");
	await drawOverlap(tool, shapes);
	await tool.run(merge);
	const names = objectNames(slideAt(tool, 1));
	expect(names).toHaveLength(1);
	const name = names[0] ?? "";
	return { tool, name, saved: await savedShape(tool, 1, name) };
}

test("slides.merge-shapes.union", async () => {
	const shapes = overlap(random("slides.merge-shapes.union"));
	const { tool, name, saved } = await mergedOne(shapes, "shape.merge-union");
	expect(name).toBe("Freeform: Shape 3");
	expect(tool.state().selection.objects).toEqual(["Freeform: Shape 3"]);
	const merged = objectNamed(tool, name, 1);
	expectFrame(merged, both(shapes));
	expect(merged.fill.colour?.theme).toBe("Accent 1");
	expect(saved.geometry).toBe("custom");
	expect(insideShape(saved, shapes.inBoth), "the shared area is covered").toBe(true);
});

test("slides.merge-shapes.subtract", async () => {
	const shapes = overlap(random("slides.merge-shapes.subtract"));
	const { saved } = await mergedOne(shapes, "shape.merge-subtract");
	expect(saved.geometry).toBe("custom");
	expectFrame(saved, shapes.rectangle);
	expect(insideShape(saved, shapes.inRectangle), "the rectangle's own area is kept").toBe(true);
	expect(insideShape(saved, shapes.inBoth), "the oval's area is taken away").toBe(false);
});

test("slides.merge-shapes.intersect", async () => {
	const shapes = overlap(random("slides.merge-shapes.intersect"));
	const { oval } = shapes;
	const { saved } = await mergedOne(shapes, "shape.merge-intersect");
	expect(saved.geometry).toBe("custom");
	expectFrame(saved, {
		left: oval.left,
		top: oval.top,
		width: oval.width / 2,
		height: oval.height / 2,
	});
	expect(insideShape(saved, shapes.inBoth), "the shared area is kept").toBe(true);
	const corner = [oval.left + oval.width * 0.03, oval.top + oval.height * 0.03] as const;
	expect(insideShape(saved, corner), "the rectangle outside the oval is left out").toBe(false);
});

test("slides.merge-shapes.fragment-combine", async () => {
	const shapes = overlap(random("slides.merge-shapes.fragment-combine"));
	const { rectangle, oval } = shapes;
	const tool = await openFixture("blank.pptx");
	await drawOverlap(tool, shapes);
	await tool.run("shape.merge-fragment");
	const pieces = slideAt(tool, 1).objects;
	expect(pieces).toHaveLength(3);
	expectOneFrame(pieces, rectangle);
	expectOneFrame(pieces, { ...oval, width: oval.width / 2, height: oval.height / 2 });
	expectOneFrame(pieces, oval);
	const { saved } = await mergedOne(shapes, "shape.merge-combine");
	expect(saved.geometry).toBe("custom");
	expectFrame(saved, both(shapes));
	expect(insideShape(saved, shapes.inRectangle), "the rectangle's own area is kept").toBe(true);
	expect(insideShape(saved, shapes.inOval), "the oval's own area is kept").toBe(true);
	expect(insideShape(saved, shapes.inBoth), "the shared area is left empty").toBe(false);
});

test("slides.merge-shapes.first-selected", async () => {
	const values = random("slides.merge-shapes.first-selected");
	const { file, box, circle } = boxAndCircle(values);
	const tool = await openFile(file);
	await selectObjects(tool, 3, circle.name);
	await tool.run("object.select", { objects: [box.name], mode: "toggle" });
	await tool.run("shape.merge-union");
	const names = objectNames(slideAt(tool, 3));
	expect(names).toHaveLength(2);
	expect(names).toContain("Title 1");
	expect(names).not.toContain(box.name);
	expect(names).not.toContain(circle.name);
	const name = names.find((each) => each !== "Title 1") ?? "";
	const merged = objectNamed(tool, name, 3);
	expectFrame(
		merged,
		boundsOf([
			[box.left, box.top],
			[box.left + box.width, box.top + box.height],
			[circle.left, circle.top],
			[circle.left + circle.width, circle.top + circle.height],
		]),
	);
	expect(merged.fill.colour?.theme).toBe("Accent 2");
	expect(textOf(merged)).toBe("");
	const saved = (await savedSlide(tool, 3)).slide.shapes.find((shape) => shape.name === name);
	expect(saved?.geometry).toBe("custom");
	for (const shape of [box, circle]) {
		expect(saved && insideShape(saved, centre(shape)), `${shape.name}'s area`).toBe(true);
	}
});

test("slides.merge-shapes.disabled", async () => {
	const deck = makeDeck(random("slides.merge-shapes.disabled"));
	const [box] = deck.shapes;
	const tool = await openFile(deck.file);
	await selectObjects(tool, 3, box?.name ?? "");
	expect(tool.state().disabled).toEqual(expect.arrayContaining(MERGES));
	await tool.run("shape.merge-union").catch(() => undefined);
	expect(objectNames(slideAt(tool, 3))).toEqual([
		"Title 1",
		...deck.shapes.map((shape) => shape.name),
	]);
});
