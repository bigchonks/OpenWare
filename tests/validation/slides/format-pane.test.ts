import { expect, test } from "vitest";
import {
	dialogSettings,
	expectFrame,
	expectNear,
	find,
	makeDeck,
	objectNamed,
	openFile,
	openFixture,
	random,
	type Slides,
	savePptx,
	selectObjects,
	shapeNamed,
	TOLERANCE,
} from "./support.ts";
import { expectSettings, numberIn, shapesOf } from "./support-arrange.ts";

async function savedShape(tool: Slides, name: string) {
	const slide = (await savePptx(tool)).slides[2];
	if (slide === undefined) throw new Error("The saved presentation has no slide 3");
	return shapeNamed(slide, name);
}

test("slides.format-pane.open", async () => {
	const deck = makeDeck(random("slides.format-pane.open"));
	const [box, circle] = shapesOf(deck, 2);
	if (box === undefined || circle === undefined) throw new Error("The deck has two shapes");
	const tool = await openFile(deck.file);
	await selectObjects(tool, 3, box.name);
	await tool.run("format.shape-pane");
	expect(tool.state().taskPane).toBe("Format Shape");
	expect(tool.state().taskPaneTab).toBe("Shape Options");
	await tool.run("object.select", { objects: [circle.name] });
	expect(tool.state().taskPane).toBe("Format Shape");
	const size = await dialogSettings(tool, "object.size");
	expectNear(numberIn(size, "width"), circle.width, TOLERANCE.length, "Width");
	expectNear(numberIn(size, "height"), circle.height, TOLERANCE.length, "Height");
});

test("slides.format-pane.size", async () => {
	const values = random("slides.format-pane.size");
	const deck = makeDeck(values);
	const [box] = shapesOf(deck, 1);
	if (box === undefined) throw new Error("The deck has a shape");
	const [width, height] = [values.int(20, 400), values.int(20, 300)];
	const scale = values.pick([values.int(10, 90), values.int(110, 200)]);
	const tool = await openFile(deck.file);
	await selectObjects(tool, 3, box.name);
	await tool.run("object.size", { width, height });
	expectFrame(objectNamed(tool, box.name), { left: box.left, top: box.top, width, height });
	await tool.run("object.size", { scaleWidth: scale });
	expectFrame(objectNamed(tool, box.name), {
		left: box.left,
		top: box.top,
		width: (width * scale) / 100,
		height,
	});
});

test("slides.format-pane.lock", async () => {
	const values = random("slides.format-pane.lock");
	const deck = makeDeck(values);
	const [box] = shapesOf(deck, 1);
	if (box === undefined) throw new Error("The deck has a shape");
	const width = values.pick([values.int(20, box.width - 10), values.int(box.width + 10, 700)]);
	const height = (box.height * width) / box.width;
	const tool = await openFile(deck.file);
	await selectObjects(tool, 3, box.name);
	await tool.run("object.size", { lockAspectRatio: true });
	await tool.run("object.size", { width });
	expectNear(
		numberIn(await dialogSettings(tool, "object.size"), "height"),
		height,
		TOLERANCE.length,
		"Height",
	);
	expectFrame(objectNamed(tool, box.name), { left: box.left, top: box.top, width, height });
	const locks = find((await savedShape(tool, box.name)).xml, "p:nvSpPr/p:cNvSpPr/a:spLocks");
	expect(["1", "true"]).toContain(locks?.attributes.noChangeAspect);
});

test("slides.format-pane.position", async () => {
	const values = random("slides.format-pane.position");
	const deck = makeDeck(values);
	const [box] = shapesOf(deck, 1);
	if (box === undefined) throw new Error("The deck has a shape");
	const [x, y, left] = [values.int(-200, 200), values.int(-150, 150), values.int(0, 700)];
	const tool = await openFile(deck.file);
	await selectObjects(tool, 3, box.name);
	await tool.run("object.position", { x, y, xFrom: "centre", yFrom: "centre" });
	const size = { width: box.width, height: box.height };
	expectFrame(objectNamed(tool, box.name), { left: 480 + x, top: 270 + y, ...size });
	await tool.run("object.position", { x: left, xFrom: "top-left" });
	expectFrame(objectNamed(tool, box.name), { left, top: 270 + y, ...size });
});

test("slides.format-pane.rotation", async () => {
	const values = random("slides.format-pane.rotation");
	const deck = makeDeck(values);
	const [box] = shapesOf(deck, 1);
	if (box === undefined) throw new Error("The deck has a shape");
	const typed = [values.int(1, 359), -values.int(1, 359), values.int(361, 719)];
	const tool = await openFile(deck.file);
	await selectObjects(tool, 3, box.name);
	for (const rotation of typed) {
		await tool.run("object.size", { rotation });
		const saved = await savedShape(tool, box.name);
		expectNear(saved.rotation, (rotation + 720) % 360, 0.1, `rot after typing ${rotation}`);
		expectFrame(saved, box);
	}
});

test("slides.format-pane.settings", async () => {
	const tool = await openFixture();
	await selectObjects(tool, 3, "Box");
	const from = { default: "top-left", options: ["top-left", "centre"] };
	await expectSettings(tool, "object.position", { xFrom: from, yFrom: from });
});
