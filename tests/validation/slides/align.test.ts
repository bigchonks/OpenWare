import { expect, test } from "vitest";
import {
	expectFrame,
	expectNear,
	makeDeck,
	objectNamed,
	openFile,
	openFixture,
	random,
	selectObjects,
	TOLERANCE,
} from "./support.ts";
import { drawFrame, type Frame, frameOf, shapesOf } from "./support-arrange.ts";

/** A deck like deck.pptx with its two shapes on slide 3 open, and those shapes, Box's and Circle's stand-ins. */
async function twoShapes(id: string) {
	const deck = makeDeck(random(id));
	const [box, circle] = shapesOf(deck, 2);
	if (box === undefined || circle === undefined) throw new Error("The deck has two shapes");
	return { tool: await openFile(deck.file), box, circle };
}

/** The left edges that space `frames` evenly from `start` to `end`, each frame's in turn, the outermost touching them. */
function distributed(frames: readonly Frame[], start: number, end: number): number[] {
	const widths = frames.map((frame) => frame.width);
	const gap = (end - start - widths.reduce((sum, width) => sum + width, 0)) / (frames.length - 1);
	let left = start;
	return widths.map((width) => {
		const at = left;
		left += width + gap;
		return at;
	});
}

test("slides.align.two-to-slide", async () => {
	const { tool, box, circle } = await twoShapes("slides.align.two-to-slide");
	await selectObjects(tool, 3, box.name, circle.name);
	await tool.run("arrange.align-left");
	expectFrame(objectNamed(tool, box.name), { ...box, left: 0 });
	expectFrame(objectNamed(tool, circle.name), { ...circle, left: 0 });
});

test("slides.align.selected", async () => {
	const { tool, box, circle } = await twoShapes("slides.align.selected");
	const top = Math.min(box.top, circle.top);
	await selectObjects(tool, 3, box.name, circle.name);
	await tool.run("arrange.align-selected");
	await tool.run("arrange.align-top");
	expectFrame(objectNamed(tool, box.name), { ...box, top });
	expectFrame(objectNamed(tool, circle.name), { ...circle, top });
	expect(tool.state().alignTo).toBe("selected");
});

test("slides.align.centre-middle", async () => {
	const { tool, box } = await twoShapes("slides.align.centre-middle");
	await selectObjects(tool, 3, box.name);
	await tool.run("arrange.align-centre");
	await tool.run("arrange.align-middle");
	expectFrame(objectNamed(tool, box.name), {
		...box,
		left: 480 - box.width / 2,
		top: 270 - box.height / 2,
	});
});

test("slides.align.right-bottom", async () => {
	const { tool, circle } = await twoShapes("slides.align.right-bottom");
	await selectObjects(tool, 3, circle.name);
	await tool.run("arrange.align-right");
	await tool.run("arrange.align-bottom");
	expectFrame(objectNamed(tool, circle.name), {
		...circle,
		left: 960 - circle.width,
		top: 540 - circle.height,
	});
});

test("slides.align.distribute", async () => {
	const values = random("slides.align.distribute");
	const size = values.int(20, 60);
	const top = values.int(60, 400);
	// Three squares left to right, the second nearer the first than the third.
	const gap = values.int(5, 100);
	const first = values.int(20, 200);
	const second = first + size + gap;
	const third = second + size + values.int(gap + 10, gap + 300);
	const tool = await openFixture("blank.pptx");
	const names: string[] = [];
	for (const left of [first, second, third])
		names.push(await drawFrame(tool, "Rectangle", { left, top, width: size, height: size }));
	const drawn = names.map((name) => frameOf(tool, name));
	const [leftmost, , rightmost] = drawn;
	if (leftmost === undefined || rightmost === undefined) throw new Error("Three were drawn");
	await tool.run("object.select", { objects: names });
	await tool.run("arrange.align-selected");
	await tool.run("arrange.distribute-horizontally");
	const between = distributed(drawn, leftmost.left, rightmost.left + rightmost.width);
	names.forEach((name, index) => {
		expectNear(frameOf(tool, name).left, between[index] ?? 0, TOLERANCE.length, `${name}'s left`);
	});
	await tool.run("arrange.align-to-slide");
	await tool.run("arrange.distribute-horizontally");
	const across = distributed(drawn, 0, 960);
	names.forEach((name, index) => {
		const frame = frameOf(tool, name);
		expectNear(frame.left, across[index] ?? 0, TOLERANCE.length, `${name}'s left`);
		expectNear(frame.top, drawn[index]?.top ?? 0, TOLERANCE.length, `${name}'s top`);
	});
});

test("slides.align.disabled", async () => {
	const { tool, box, circle } = await twoShapes("slides.align.disabled");
	await selectObjects(tool, 3, box.name);
	expect(tool.state().alignTo).toBe("slide");
	expect(tool.state().disabled).toContain("arrange.align-selected");
	await tool.run("object.select", { objects: [box.name, circle.name] });
	await tool.run("arrange.align-selected");
	expect(tool.state().alignTo).toBe("selected");
	expect(tool.state().disabled).toEqual(
		expect.arrayContaining(["arrange.distribute-horizontally", "arrange.distribute-vertically"]),
	);
});
