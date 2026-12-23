import { expect, test } from "vitest";
import {
	expectFrame,
	expectNear,
	objectNamed,
	type Press,
	problemAfter,
	random,
	TOLERANCE,
} from "./support.ts";
import {
	adjustment,
	boundsOf,
	corners,
	expectDisabled,
	expectPoint,
	expectSamePoints,
	type Frame,
	fillName,
	openDrawing,
	type Point,
	savedObject,
	savedPaths,
	TEXT_BOX,
	textInside,
	withDrawn,
	withLine,
} from "./support-shapes.ts";

/** A rectangle's corners from the top-left, clockwise, as Edit Points counts them. */
function cornersOf({ left, top, width, height }: Frame): [Point, Point, Point, Point] {
	const [right, bottom] = [left + width, top + height];
	return [
		[left, top],
		[right, top],
		[right, bottom],
		[left, bottom],
	];
}

/** Expects the points Edit Points lists, in order. */
function expectListed(tool: Press, name: string, expected: readonly Point[]): void {
	const { editPoints } = tool.state();
	expect(editPoints?.object).toBe(name);
	expect(editPoints?.points).toHaveLength(expected.length);
	expected.forEach((point, index) => {
		expectPoint(editPoints?.points[index], point, `point ${index}`);
	});
}

test("press.edit-shape.change", async () => {
	const { tool, box, note } = await openDrawing(random("press.edit-shape.change"), TEXT_BOX);
	await tool.run("shape.change", { shape: "Oval" });
	const changed = objectNamed(tool, TEXT_BOX);
	expectFrame(changed, box);
	expect(changed.fill.kind).toBe("none");
	expectNear(changed.line.width, 0.5, 0.01, "the outline's width");
	expect(textInside(tool, TEXT_BOX)).toBe(note);
	expect((await savedObject(tool, TEXT_BOX)).geometry).toBe("ellipse");
});

test("press.edit-shape.adjust", async () => {
	const values = random("press.edit-shape.adjust");
	const { tool, frame, name } = await withDrawn(values, "Rectangle: Rounded Corners");
	const short = Math.min(frame.width, frame.height);
	const radius = values.int(Math.ceil(short * 0.05), Math.floor(short * 0.45));
	const past = values.int(Math.ceil(short * 0.6), frame.width);
	const tolerance = (TOLERANCE.length / short) * 100_000;
	await tool.run("shape.adjust", { handle: 0, x: frame.left + radius, y: frame.top });
	const first = adjustment(await savedObject(tool, name), "adj");
	expectNear(first, (radius / short) * 100_000, tolerance, "adj after the first drag");
	await tool.run("shape.adjust", { handle: 0, x: frame.left + past, y: frame.top });
	const second = adjustment(await savedObject(tool, name), "adj");
	expectNear(second, 50_000, tolerance, "adj after the second drag");
});

/** The way out of a rectangle at each of its corners. */
const OUTWARDS: readonly Point[] = [
	[-1, -1],
	[1, -1],
	[1, 1],
	[-1, 1],
];

test("press.edit-shape.move-point", async () => {
	const values = random("press.edit-shape.move-point");
	const { tool, frame, name } = await withDrawn(values, "Rectangle");
	const points = cornersOf(frame);
	const moved = values.int(0, 3);
	const [corner, way] = [points[moved] ?? [0, 0], OUTWARDS[moved] ?? [1, 1]];
	const dropped: Point = [
		corner[0] + way[0] * values.int(10, 60),
		corner[1] + way[1] * values.int(10, 60),
	];
	const expected = points.map((point, index) => (index === moved ? dropped : point));
	await tool.run("shape.edit-points", { on: true });
	expectListed(tool, name, points);
	await tool.run("shape.move-point", { point: moved, x: dropped[0], y: dropped[1] });
	await tool.run("shape.edit-points", { on: false });
	expect(tool.state().editPoints).toBeNull();
	expectFrame(objectNamed(tool, name), boundsOf(expected));
	expect(fillName(tool, name)).toBe("Accent 1");
	expectSamePoints((await savedPaths(tool, name)).flatMap(corners), expected);
});

test("press.edit-shape.add-delete", async () => {
	const values = random("press.edit-shape.add-delete");
	const { tool, frame, name } = await withDrawn(values, "Rectangle");
	const [first, second, third] = cornersOf(frame);
	const share = values.int(Math.round(frame.width * 0.2), Math.round(frame.width * 0.8));
	const added: Point = [frame.left + share, frame.top];
	const outline = [first, added, second, third];
	const missing = values.int(5, 30);
	await tool.run("shape.edit-points", { on: true });
	await tool.run("shape.delete-point", { point: 3 });
	await tool.run("shape.add-point", { x: added[0], y: added[1] });
	expectListed(tool, name, outline);
	const problem = await problemAfter(tool, () =>
		tool.run("shape.delete-point", { point: missing }),
	);
	expect(problem).toBe(`There is no point ${missing}.`);
	expectListed(tool, name, outline);
	expectFrame(objectNamed(tool, name), frame);
	const paths = await savedPaths(tool, name);
	expect(paths.map((path) => path.closed)).toEqual([true]);
	expectSamePoints(paths.flatMap(corners), outline);
});

test("press.edit-shape.segments", async () => {
	const values = random("press.edit-shape.segments");
	const { tool, frame, name } = await withDrawn(values, "Rectangle");
	const [first, second, third, fourth] = cornersOf(frame);
	const outline = [second, third, fourth, first];
	await tool.run("shape.edit-points", { on: true });
	await tool.run("shape.delete-segment", { point: 0 });
	expectListed(tool, name, outline);
	await tool.run("shape.point-type", { point: 1, type: "smooth" });
	const [path, ...others] = await savedPaths(tool, name);
	expect([path?.closed, others.length]).toEqual([false, 0]);
	expect(path?.vertices).toHaveLength(4);
	outline.forEach((point, index) => {
		expectPoint(path?.vertices[index], point, `point ${index} of the path`);
	});
	expect(path?.segments.slice(0, 2)).toEqual(["a:cubicBezTo", "a:cubicBezTo"]);
});

test("press.edit-shape.disabled", async () => {
	const { tool, name } = await withLine(random("press.edit-shape.disabled"));
	expectDisabled(tool, "shape.change", "shape.edit-points", "shape.move-point");
	const before = objectNamed(tool, name);
	await tool.run("shape.change", { shape: "Oval" }).catch(() => undefined);
	expect(objectNamed(tool, name)).toEqual(before);
	expect((await savedObject(tool, name)).geometry).toBe("line");
});
