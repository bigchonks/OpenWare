import { expect, test } from "vitest";
import type { Random } from "../../harness/seed.ts";
import {
	currentSlide,
	expectFrame,
	makeDeck,
	objectNamed,
	openFile,
	openFixture,
	random,
	savePptx,
	selectObjects,
	shapeNamed,
} from "./support.ts";
import {
	centre,
	clearFrame,
	clearMove,
	drawFrame,
	type Frame,
	findClear,
	frameOf,
	guideDeck,
	moved,
	SLIDE,
	shapesOf,
	TITLE,
} from "./support-arrange.ts";

// The decks' shapes, and where each drag or resize ends, lie clear of every smart guide unless the
// criterion is about one, so no guide pulls an object the test expects to land exactly.

test("slides.move-resize.drag", async () => {
	const values = random("slides.move-resize.drag");
	const deck = guideDeck(values);
	const [box, circle] = shapesOf(deck, 2);
	if (box === undefined || circle === undefined) throw new Error("The deck has two shapes");
	const others = [SLIDE, TITLE, circle];
	const [dx, dy] = [clearMove(values, box, others, "x"), clearMove(values, box, others, "y")];
	const from = centre(box);
	const tool = await openFile(deck.file);
	await selectObjects(tool, 3, box.name);
	await tool.run("object.drag", { x: from.x, y: from.y, toX: from.x + dx, toY: from.y + dy });
	expectFrame(objectNamed(tool, box.name), moved(box, dx, dy));
});

/** Draws `drawn` on blank.pptx and drags it by its centre to `to`; returns its frames before and after. */
async function dragToward(drawn: Frame, to: { x: number; y: number }, alt: boolean) {
	const tool = await openFixture("blank.pptx");
	const name = await drawFrame(tool, "Rectangle", drawn);
	const before = frameOf(tool, name);
	const from = centre(before);
	await tool.run("object.drag", { x: from.x, y: from.y, toX: to.x, toY: to.y, alt });
	return { before, after: frameOf(tool, name) };
}

test("slides.move-resize.smart-guides", async () => {
	const values = random("slides.move-resize.smart-guides");
	const [width, height] = [values.int(60, 400), values.int(40, 300)];
	const drawn = {
		left: values.int(10, 950 - width),
		top: values.int(10, 530 - height),
		width,
		height,
	};
	// The rectangle's centre is dropped 0.5 to 3 pt from the slide's centre; nothing else is near a guide.
	const to = {
		x: 480 + values.float(0.5, 3) * values.pick([-1, 1]),
		y: 270 + values.float(0.5, 3) * values.pick([-1, 1]),
	};
	const snapped = await dragToward(drawn, to, false);
	const size = { width: snapped.before.width, height: snapped.before.height };
	expectFrame(snapped.after, { left: 480 - size.width / 2, top: 270 - size.height / 2, ...size });
	const free = await dragToward(drawn, to, true);
	const start = centre(free.before);
	expectFrame(free.after, moved(free.before, to.x - start.x, to.y - start.y));
});

test("slides.move-resize.shift-ctrl", async () => {
	const values = random("slides.move-resize.shift-ctrl");
	const deck = guideDeck(values);
	const [box, circle] = shapesOf(deck, 2);
	if (box === undefined || circle === undefined) throw new Error("The deck has two shapes");
	const across = clearMove(values, box, [SLIDE, TITLE, circle], "x");
	const askew = values.int(1, Math.floor(Math.abs(across) / 2)) * values.pick([-1, 1]);
	const boxTo = moved(box, across, 0);
	const down = clearMove(values, circle, [SLIDE, TITLE, boxTo, circle], "y");
	const tool = await openFile(deck.file);
	await selectObjects(tool, 3, box.name);
	const from = centre(box);
	await tool.run("object.drag", {
		x: from.x,
		y: from.y,
		toX: from.x + across,
		toY: from.y + askew,
		shift: true,
	});
	expectFrame(objectNamed(tool, box.name), boxTo);
	const start = centre(circle);
	await tool.run("object.drag", {
		x: start.x,
		y: start.y,
		toX: start.x,
		toY: start.y + down,
		ctrl: true,
	});
	expectFrame(objectNamed(tool, circle.name), circle);
	const objects = currentSlide(tool).objects;
	expect(objects).toHaveLength(4);
	const copy = objects.at(-1);
	if (copy === undefined) throw new Error("The slide has no objects");
	expect(copy.name).not.toBe(circle.name);
	expectFrame(copy, moved(circle, 0, down));
});

test("slides.move-resize.keys", async () => {
	const deck = makeDeck(random("slides.move-resize.keys"));
	const [box] = shapesOf(deck, 1);
	if (box === undefined) throw new Error("The deck has a shape");
	const tool = await openFile(deck.file);
	await selectObjects(tool, 3, box.name);
	await tool.run("object.nudge", { direction: "right" });
	await tool.run("object.nudge", { direction: "right" });
	await tool.run("object.nudge", { direction: "down", fine: true });
	await tool.run("object.resize-key", { direction: "right" });
	await tool.run("object.resize-key", { direction: "up", fine: true });
	expectFrame(objectNamed(tool, box.name), {
		left: box.left + 12,
		top: box.top + 1,
		width: box.width + 6,
		height: box.height + 1,
	});
});

test("slides.move-resize.handles", async () => {
	const values = random("slides.move-resize.handles");
	const deck = guideDeck(values);
	const [box, circle] = shapesOf(deck, 2);
	if (box === undefined || circle === undefined) throw new Error("The deck has two shapes");
	const others = [SLIDE, TITLE, circle];
	const grown = clearFrame(others, () => ({
		left: box.left,
		top: box.top,
		width: values.int(40, 900 - box.left),
		height: values.int(30, 530 - box.top),
	}));
	// The right handle is dropped left of the left edge, so the shape flips.
	const flipped = clearFrame(others, () => {
		const width = values.int(4, Math.max(4, box.left - 4));
		return { ...grown, left: box.left - width, width };
	}, ["x"]);
	const tool = await openFile(deck.file);
	await selectObjects(tool, 3, box.name);
	await tool.run("object.resize", {
		handle: "bottom-right",
		toX: grown.left + grown.width,
		toY: grown.top + grown.height,
	});
	expectFrame(objectNamed(tool, box.name), grown);
	await tool.run("object.resize", { handle: "right", toX: flipped.left, toY: centre(grown).y });
	expectFrame(objectNamed(tool, box.name), flipped);
	const slide = (await savePptx(tool)).slides[2];
	if (slide === undefined) throw new Error("The saved presentation has no slide 3");
	expect(shapeNamed(slide, box.name).flipH).toBe(true);
});

/**
 * A made deck whose Box can grow from its bottom-right handle with Shift, and whose Circle can grow
 * about its centre, to frames clear of every guide: another deck is drawn when one is boxed in.
 */
function growingDeck(values: Random) {
	for (let decks = 0; decks < 100; decks++) {
		// Box stands high enough on the slide to grow to twice its size and stay on it.
		const deck = guideDeck(values, 360);
		const [box, circle] = shapesOf(deck, 2);
		if (box === undefined || circle === undefined) throw new Error("The deck has two shapes");
		// Shift: the handle is dropped with the width and height grown by different shares.
		let dropped = { x: 0, y: 0 };
		const boxTo = findClear(
			[SLIDE, TITLE, circle],
			() => {
				const larger = values.float(1.25, 2);
				const [across = 1, down = 1] = values.shuffle([larger, values.float(1.05, larger - 0.1)]);
				dropped = { x: box.left + box.width * across, y: box.top + box.height * down };
				return { ...box, width: box.width * larger, height: box.height * larger };
			},
			["x", "y"],
			200,
		);
		// Ctrl: the right handle moves out, and the left edge moves out as far.
		const out = (frame: Frame) => {
			const by = values.int(4, 60);
			return { ...frame, left: frame.left - by, width: frame.width + 2 * by };
		};
		const circleTo = boxTo && findClear([SLIDE, TITLE, boxTo], () => out(circle), ["x"], 200);
		if (boxTo !== undefined && circleTo !== undefined)
			return { deck, box, circle, boxTo, dropped, circleTo };
	}
	throw new Error("No deck lets Box and Circle grow clear of the guides");
}

test("slides.move-resize.handle-modifiers", async () => {
	const { deck, box, circle, boxTo, dropped, circleTo } = growingDeck(
		random("slides.move-resize.handle-modifiers"),
	);
	const tool = await openFile(deck.file);
	await selectObjects(tool, 3, box.name);
	await tool.run("object.resize", {
		handle: "bottom-right",
		toX: dropped.x,
		toY: dropped.y,
		shift: true,
	});
	expectFrame(objectNamed(tool, box.name), boxTo);
	await tool.run("object.select", { objects: [circle.name] });
	await tool.run("object.resize", {
		handle: "right",
		toX: circleTo.left + circleTo.width,
		toY: centre(circle).y,
		ctrl: true,
	});
	expectFrame(objectNamed(tool, circle.name), circleTo);
});
