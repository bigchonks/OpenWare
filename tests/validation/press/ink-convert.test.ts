import { expect, test } from "vitest";
import type { Random } from "../../harness/seed.ts";
import {
	descendants,
	expectFrame,
	expectNear,
	newDocument,
	objectNamed,
	objectNames,
	random,
	saveDocx,
	selectObjects,
	TOLERANCE,
	textAt,
} from "./support.ts";
import { type Frame, moved, outline, type Point, twoStrokes } from "./support-arrange.ts";

/** A frame for a rectangle drawn by hand, in the page's upper part. */
function handDrawn(values: Random): Frame {
	const [left, top] = [values.int(80, 200), values.int(120, 220)];
	return { left, top, width: values.int(150, 300), height: values.int(80, 150) };
}

test("press.ink-convert.shape", async () => {
	const frame = handDrawn(random("press.ink-convert.shape"));
	const tool = await newDocument();
	await tool.run("ink.to-shape", { on: true });
	await tool.run("ink.pen", { pen: 1 });
	await tool.run("ink.drag", { points: outline(frame) });
	expect(objectNames(tool)).toEqual(["Rectangle 1"]);
	const box = objectNamed(tool, "Rectangle 1");
	expect(box.kind).toBe("shape");
	expectFrame(box, frame, TOLERANCE.about);
	expect(box.wrapping).toBe("in-front");
	expect(box.fill.kind).toBe("none");
	expect(box.line.kind).toBe("solid");
	expect(box.line.colour?.hex).toBe("#000000");
	expectNear(box.line.width, 1, 0.3, "the outline's width");
	expect(objectNamed(await saveDocx(tool), "Rectangle 1").geometry).toBe("rect");
});

test("press.ink-convert.hold", async () => {
	const values = random("press.ink-convert.hold");
	const frame = handDrawn(values);
	const lower = moved(frame, 0, values.int(200, 300));
	const tool = await newDocument();
	await tool.run("ink.to-shape", { on: false });
	await tool.run("ink.pen", { pen: 1 });
	await tool.run("ink.drag", { points: outline(frame) });
	await tool.run("ink.drag", { points: outline(lower), hold: true });
	expect(objectNames(tool)).toEqual(["Ink 1", "Rectangle 2"]);
	expect(objectNamed(tool, "Ink 1").kind).toBe("ink");
	expect(objectNamed(tool, "Rectangle 2").kind).toBe("shape");
	expectFrame(objectNamed(tool, "Rectangle 2"), lower, TOLERANCE.about);
});

test("press.ink-convert.maths", async () => {
	const values = random("press.ink-convert.maths");
	const [dx, dy] = [values.int(-20, 250), values.int(-80, 300)];
	const strokes: [Point, Point][] = [
		[
			[100, 200],
			[100, 230],
		],
		[
			[115, 215],
			[135, 215],
		],
		[
			[125, 205],
			[125, 225],
		],
		[
			[150, 200],
			[150, 230],
		],
	];
	const tool = await newDocument();
	await tool.run("ink.pen", { pen: 1 });
	for (const stroke of strokes) {
		await tool.run("ink.drag", { points: stroke.map(([x, y]) => [x + dx, y + dy]) });
	}
	await tool.run("ink.select");
	await selectObjects(tool, "Ink 1", "Ink 2", "Ink 3", "Ink 4");
	await tool.run("ink.to-maths");
	const { objects } = tool.state();
	expect(objects.map((object) => object.kind)).toEqual(["equation"]);
	expect(objects[0]?.wrapping).toBe("in-line");
	expect(objects[0]?.anchor).toEqual({ in: null, paragraph: 1, offset: 0 });
	expect(textAt(tool, 1)).toBe("\uFFFC");
	const equations = descendants((await saveDocx(tool)).document, "m:oMath");
	expect(equations).toHaveLength(1);
	const text = descendants(equations[0], "m:t").map((each) => each.text);
	expect(text.join("").replace(/\s/g, "")).toBe("1+1");
});

test("press.ink-convert.replay", async () => {
	const values = random("press.ink-convert.replay");
	const [first, second] = twoStrokes(values);
	const lower = values.int(30, 60);
	const third = first.map(([x, y]): Point => [x, y + lower]);
	const tool = await newDocument();
	await tool.run("ink.pen", { pen: 1 });
	for (const points of [first, second, third]) await tool.run("ink.drag", { points });
	await tool.run("ink.select");
	const [front, ...rest] = values.pick([
		["Ink 1", "Ink 2", "Ink 3"],
		["Ink 2", "Ink 1", "Ink 3"],
	]) as [string, ...string[]];
	await selectObjects(tool, front);
	await tool.run("arrange.bring-to-front");
	expect(objectNames(tool)).toEqual([...rest, front]);
	const kept = () => {
		const { document, body, objects, undo, redo } = tool.state();
		return { document, body, objects, undo, redo };
	};
	const before = kept();
	expect(await tool.run("ink.replay")).toEqual(["Ink 1", "Ink 2", "Ink 3"]);
	expect(kept()).toEqual(before);
});
