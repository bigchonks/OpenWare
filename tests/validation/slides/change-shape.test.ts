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
	textOf,
} from "./support.ts";
import {
	adjustment,
	boundsOf,
	boxAndCircle,
	centre,
	corners,
	customPaths,
	drawFrame,
	expectPoint,
	expectSamePoints,
	leftPoint,
	type Point,
	rightPoint,
	savedShape,
} from "./support-shapes.ts";

test("slides.change-shape.keeps-format", async () => {
	const deck = makeDeck(random("slides.change-shape.keeps-format"));
	const [box] = deck.shapes;
	if (box === undefined) throw new Error("The deck has a shape");
	const tool = await openFile(deck.file);
	await selectObjects(tool, 3, box.name);
	await tool.run("shape.change", { shape: "Oval" });
	const changed = objectNamed(tool, box.name, 3);
	expectFrame(changed, box);
	expect(changed.fill.colour?.theme).toBe("Accent 1");
	expect(textOf(changed)).toBe(box.text);
	expect((await savedShape(tool, 3, box.name)).geometry).toBe("ellipse");
});

test("slides.change-shape.adjust", async () => {
	const values = random("slides.change-shape.adjust");
	const frame = {
		left: values.int(40, 400),
		top: values.int(40, 250),
		width: values.int(120, 400),
		height: values.int(80, 250),
	};
	const short = Math.min(frame.width, frame.height);
	const radius = values.int(Math.ceil(short * 0.05), Math.floor(short * 0.45));
	const past = values.int(Math.ceil(short * 0.6), frame.width);
	const tolerance = (TOLERANCE.length / short) * 100_000;
	const tool = await openFixture("blank.pptx");
	const name = await drawFrame(tool, "Rectangle: Rounded Corners", frame);
	await tool.run("shape.adjust", { handle: 0, x: frame.left + radius, y: frame.top });
	const first = adjustment(await savedShape(tool, 1, name), "adj");
	expectNear(first, (radius / short) * 100_000, tolerance, "adj after the first drag");
	await tool.run("shape.adjust", { handle: 0, x: frame.left + past, y: frame.top });
	const second = adjustment(await savedShape(tool, 1, name), "adj");
	expectNear(second, 50_000, tolerance, "adj after the second drag");
});

/** A rectangle with room around it, and its corners from the top-left, clockwise, as Edit Points counts them. */
function rectangle(values: ReturnType<typeof random>) {
	const frame = {
		left: values.int(100, 400),
		top: values.int(100, 200),
		width: values.int(120, 360),
		height: values.int(80, 240),
	};
	const [right, bottom] = [frame.left + frame.width, frame.top + frame.height];
	const points: Point[] = [
		[frame.left, frame.top],
		[right, frame.top],
		[right, bottom],
		[frame.left, bottom],
	];
	return { frame, points };
}

test("slides.change-shape.move-point", async () => {
	const values = random("slides.change-shape.move-point");
	const { frame, points } = rectangle(values);
	const moved = values.int(0, 3);
	// Each corner moves away from the rectangle, as the criterion's top-right one does.
	const outwards: readonly Point[] = [
		[-1, -1],
		[1, -1],
		[1, 1],
		[-1, 1],
	];
	const [signX, signY] = outwards[moved] ?? [1, 1];
	const corner = points[moved] ?? [0, 0];
	const dropped: Point = [
		corner[0] + signX * values.int(10, 80),
		corner[1] + signY * values.int(10, 80),
	];
	const expected = points.map((point, index) => (index === moved ? dropped : point));
	const tool = await openFixture("blank.pptx");
	const name = await drawFrame(tool, "Rectangle", frame);
	await tool.run("shape.edit-points", { on: true });
	expect(tool.state().editPoints?.object).toBe(name);
	expectPoint(tool.state().editPoints?.points[moved], corner, `point ${moved}`);
	await tool.run("shape.move-point", { point: moved, x: dropped[0], y: dropped[1] });
	await tool.run("shape.edit-points", { on: false });
	const shape = objectNamed(tool, name, 1);
	expectFrame(shape, boundsOf(expected));
	expect(shape.fill.colour?.theme).toBe("Accent 1");
	const saved = await savedShape(tool, 1, name);
	expect(saved.geometry).toBe("custom");
	expectSamePoints(customPaths(saved).flatMap(corners), expected);
});

test("slides.change-shape.add-delete", async () => {
	const values = random("slides.change-shape.add-delete");
	const { frame } = rectangle(values);
	const [right, bottom] = [frame.left + frame.width, frame.top + frame.height];
	const added: Point = [
		frame.left + values.int(Math.round(frame.width * 0.2), Math.round(frame.width * 0.8)),
		frame.top,
	];
	const tool = await openFixture("blank.pptx");
	const name = await drawFrame(tool, "Rectangle", frame);
	await tool.run("shape.edit-points", { on: true });
	expectPoint(tool.state().editPoints?.points[3], [frame.left, bottom], "point 3");
	await tool.run("shape.delete-point", { point: 3 });
	await tool.run("shape.add-point", { x: added[0], y: added[1] });
	const outline: Point[] = [[frame.left, frame.top], added, [right, frame.top], [right, bottom]];
	const listed = tool.state().editPoints?.points ?? [];
	expect(listed).toHaveLength(4);
	outline.forEach((point, index) => {
		expectPoint(listed[index], point, `point ${index}`);
	});
	expectFrame(objectNamed(tool, name, 1), frame);
	const paths = customPaths(await savedShape(tool, 1, name));
	expect(paths.map((path) => path.closed)).toEqual([true]);
	expectSamePoints(paths.flatMap(corners), outline);
});

test("slides.change-shape.reroute", async () => {
	const values = random("slides.change-shape.reroute");
	const { file, box, circle } = boxAndCircle(values, { level: true });
	const left = values.int(20, box.left - circle.width - 20);
	const moved = { ...circle, left };
	const tool = await openFile(file);
	await tool.run("slide.select", { slide: 3 });
	const [start, end] = [rightPoint(box), leftPoint(circle)];
	await tool.run("shape.draw", {
		shape: "Connector: Elbow",
		x: start[0],
		y: start[1],
		toX: end[0],
		toY: end[1],
	});
	const connector = tool.state().selection.objects[0] ?? "";
	const [x, y] = centre(circle);
	await tool.run("object.drag", { x, y, toX: x + left - circle.left, toY: y, alt: true });
	expectFrame(objectNamed(tool, circle.name, 3), moved);
	await tool.run("object.select", { objects: [connector] });
	await tool.run("shape.reroute");
	const routed = objectNamed(tool, connector, 3);
	expectPoint(routed.ends?.start, leftPoint(box), "start");
	expectPoint(routed.ends?.end, rightPoint(moved), "end");
	expect(routed.glue).toEqual({ start: box.name, end: circle.name });
});

test("slides.change-shape.disabled", async () => {
	const values = random("slides.change-shape.disabled");
	const [x, y] = [values.int(40, 400), values.int(40, 500)];
	const length = values.int(60, 500);
	const tool = await openFixture("blank.pptx");
	await tool.run("shape.draw", { shape: "Line", x, y, toX: x + length, toY: y });
	const name = tool.state().selection.objects[0] ?? "";
	expect(tool.state().disabled).toEqual(
		expect.arrayContaining(["shape.change", "shape.edit-points"]),
	);
	const before = objectNamed(tool, name, 1);
	await tool.run("shape.change", { shape: "Oval" }).catch(() => undefined);
	expect(objectNamed(tool, name, 1)).toEqual(before);
	const saved = await savedShape(tool, 1, name);
	expect([saved.element, saved.geometry]).toEqual(["p:cxnSp", "line"]);
});
