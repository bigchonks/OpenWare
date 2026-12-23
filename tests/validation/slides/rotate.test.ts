import { expect, test } from "vitest";
import {
	expectFrame,
	expectNear,
	makeDeck,
	objectNamed,
	openFile,
	random,
	type Slides,
	savePptx,
	selectObjects,
	shapeNamed,
	TOLERANCE,
} from "./support.ts";
import { centre, expectAngle, shapesOf } from "./support-arrange.ts";

const ROTATE = [
	"arrange.rotate-right",
	"arrange.rotate-left",
	"arrange.flip-vertical",
	"arrange.flip-horizontal",
];

async function savedShape(tool: Slides, name: string) {
	const slide = (await savePptx(tool)).slides[2];
	if (slide === undefined) throw new Error("The saved presentation has no slide 3");
	return shapeNamed(slide, name);
}

test("slides.rotate.right-left", async () => {
	const deck = makeDeck(random("slides.rotate.right-left"));
	const [box] = shapesOf(deck, 1);
	if (box === undefined) throw new Error("The deck has a shape");
	const tool = await openFile(deck.file);
	await selectObjects(tool, 3, box.name);
	await tool.run("arrange.rotate-right");
	expectNear((await savedShape(tool, box.name)).rotation, 90, 0.1, "rot after Rotate Right 90°");
	await tool.run("arrange.rotate-left");
	await tool.run("arrange.rotate-left");
	const saved = await savedShape(tool, box.name);
	expectNear(saved.rotation, 270, 0.1, "rot at the end");
	expectFrame(saved, box);
});

test("slides.rotate.flip", async () => {
	const values = random("slides.rotate.flip");
	const deck = makeDeck(values);
	const [box] = shapesOf(deck, 1);
	if (box === undefined) throw new Error("The deck has a shape");
	const rotation = values.int(1, 359);
	const tool = await openFile(deck.file);
	await selectObjects(tool, 3, box.name);
	await tool.run("arrange.flip-horizontal");
	const first = await savedShape(tool, box.name);
	expect([first.flipH, first.flipV]).toEqual([true, false]);
	await tool.run("arrange.flip-vertical");
	const second = await savedShape(tool, box.name);
	expect([second.flipH, second.flipV]).toEqual([true, true]);
	await tool.run("object.size", { rotation });
	await tool.run("arrange.flip-horizontal");
	const last = await savedShape(tool, box.name);
	expect([last.flipH, last.flipV]).toEqual([false, true]);
	expectNear(last.rotation, 360 - rotation, 0.1, "rot at the end");
});

test("slides.rotate.handle", async () => {
	const values = random("slides.rotate.handle");
	const deck = makeDeck(values);
	const [box] = shapesOf(deck, 1);
	if (box === undefined) throw new Error("The deck has a shape");
	const middle = centre(box);
	const radius = values.int(30, 50);
	const toward = (degrees: number) => ({
		toX: middle.x + radius * Math.sin((degrees * Math.PI) / 180),
		toY: middle.y - radius * Math.cos((degrees * Math.PI) / 180),
	});
	const first = values.int(1, 359);
	const step = values.int(0, 23);
	const second = step * 15 + values.int(1, 6) * values.pick([-1, 1]);
	const tool = await openFile(deck.file);
	await selectObjects(tool, 3, box.name);
	await tool.run("object.rotate-drag", toward(first));
	expectAngle(objectNamed(tool, box.name).rotation, first, TOLERANCE.angle, "after the first drag");
	await tool.run("object.rotate-drag", { ...toward(second), shift: true });
	const turned = objectNamed(tool, box.name);
	expectAngle(turned.rotation, step * 15, TOLERANCE.angle, "after the drag with Shift");
	const now = centre(turned);
	expectNear(now.x, middle.x, TOLERANCE.length, "the centre's x");
	expectNear(now.y, middle.y, TOLERANCE.length, "the centre's y");
});

test("slides.rotate.keys", async () => {
	const values = random("slides.rotate.keys");
	const deck = makeDeck(values);
	const [box] = shapesOf(deck, 1);
	if (box === undefined) throw new Error("The deck has a shape");
	const right = values.int(1, 4);
	const left = values.int(right + 1, right + 4);
	const tool = await openFile(deck.file);
	await selectObjects(tool, 3, box.name);
	for (let press = 0; press < right; press++)
		await tool.run("object.rotate-step", { direction: "right" });
	expectAngle(objectNamed(tool, box.name).rotation, right * 15, 0.1, "after Alt+Right Arrow");
	for (let press = 0; press < left; press++)
		await tool.run("object.rotate-step", { direction: "left" });
	const rotation = objectNamed(tool, box.name).rotation;
	expectNear(rotation, 360 + (right - left) * 15, 0.1, "after Alt+Left Arrow");
});

test("slides.rotate.several", async () => {
	const deck = makeDeck(random("slides.rotate.several"));
	const shapes = shapesOf(deck, 2);
	const tool = await openFile(deck.file);
	await selectObjects(tool, 3, ...shapes.map((shape) => shape.name));
	await tool.run("arrange.rotate-right");
	for (const shape of shapes) {
		const turned = objectNamed(tool, shape.name);
		expectNear(turned.rotation, 90, 0.1, `${shape.name}'s rotation`);
		expectFrame(turned, shape);
	}
	await tool.run("select.none");
	expect(tool.state().disabled).toEqual(expect.arrayContaining(ROTATE));
});
