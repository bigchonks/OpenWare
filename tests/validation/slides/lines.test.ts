import { expect, test } from "vitest";
import {
	expectFrame,
	find,
	objectNamed,
	objectNames,
	openFile,
	openFixture,
	random,
	shapeNamed,
	slideAt,
} from "./support.ts";
import {
	boundsOf,
	boxAndCircle,
	centre,
	corners,
	customPaths,
	expectPoint,
	expectSamePoints,
	expectSides,
	leftPoint,
	type Point,
	rightPoint,
	savedShape,
	savedSlide,
} from "./support-shapes.ts";

test("slides.lines.line", async () => {
	const values = random("slides.lines.line");
	const [x, y] = [values.int(40, 400), values.int(40, 250)];
	const [toX, toY] = [x + values.int(60, 400), y + values.int(40, 250)];
	const tool = await openFixture("blank.pptx");
	await tool.run("shape.choose", { shape: "Line" });
	await tool.run("shape.draw", { x, y, toX, toY });
	const line = objectNamed(tool, "Straight Connector 1", 1);
	expectPoint(line.ends?.start, [x, y], "start");
	expectPoint(line.ends?.end, [toX, toY], "end");
	expectFrame(line, { left: x, top: y, width: toX - x, height: toY - y });
	expect(line.line.kind).toBe("solid");
	expect(line.line.colour?.theme).toBe("Accent 1");
	expect(line.fill.kind).toBe("none");
	const saved = await savedShape(tool, 1, "Straight Connector 1");
	expect(saved.element).toBe("p:cxnSp");
	expect(saved.geometry).toBe("line");
});

test("slides.lines.shift", async () => {
	const values = random("slides.lines.shift");
	const [x, y] = [values.int(40, 300), values.int(140, 300)];
	const across = values.int(150, 400);
	const off = values.pick([-1, 1]) * values.int(5, Math.floor(across * 0.3));
	const arrow = { x: values.int(40, 300), y: values.int(380, 500), length: values.int(100, 400) };
	const tool = await openFixture("blank.pptx");
	await tool.run("shape.draw", { shape: "Line", x, y, toX: x + across, toY: y + off, shift: true });
	await tool.run("shape.draw", {
		shape: "Line Arrow",
		x: arrow.x,
		y: arrow.y,
		toX: arrow.x + arrow.length,
		toY: arrow.y,
	});
	expect(objectNames(slideAt(tool, 1))).toEqual([
		"Straight Connector 1",
		"Straight Arrow Connector 2",
	]);
	const first = objectNamed(tool, "Straight Connector 1", 1);
	expectPoint(first.ends?.start, [x, y], "start");
	expectPoint(first.ends?.end, [x + across, y], "end");
	const line = find((await savedShape(tool, 1, "Straight Arrow Connector 2")).xml, "p:spPr/a:ln");
	expect(find(line, "a:tailEnd")?.attributes.type).toBe("triangle");
	expect(find(line, "a:headEnd")?.attributes.type ?? "none").toBe("none");
});

test("slides.lines.glue", async () => {
	const values = random("slides.lines.glue");
	const { file, box, circle } = boxAndCircle(values);
	const [start, end] = [rightPoint(box), leftPoint(circle)];
	const down = values.int(30, 120);
	const tool = await openFile(file);
	await tool.run("slide.select", { slide: 3 });
	await tool.run("shape.draw", {
		shape: "Connector: Elbow",
		x: start[0],
		y: start[1],
		toX: end[0],
		toY: end[1],
	});
	const connector = tool.state().selection.objects[0] ?? "";
	const [x, y] = centre(circle);
	await tool.run("object.drag", { x, y, toX: x, toY: y + down, alt: true });
	expectFrame(objectNamed(tool, circle.name), { ...circle, top: circle.top + down });
	const moved = objectNamed(tool, connector);
	expectPoint(moved.ends?.start, start, "start");
	expectPoint(moved.ends?.end, [end[0], end[1] + down], "end");
	expect(moved.glue).toEqual({ start: box.name, end: circle.name });
	const { slide } = await savedSlide(tool, 3);
	const glued = find(shapeNamed(slide, connector).xml, "p:nvCxnSpPr/p:cNvCxnSpPr");
	expect(find(glued, "a:stCxn")?.attributes.id).toBe(String(shapeNamed(slide, box.name).id));
	expect(find(glued, "a:endCxn")?.attributes.id).toBe(String(shapeNamed(slide, circle.name).id));
});

test("slides.lines.loose", async () => {
	const values = random("slides.lines.loose");
	const { file, box, circle } = boxAndCircle(values);
	const start = rightPoint(box);
	const end: Point = [start[0] + values.int(20, circle.left - start[0] - 20), start[1]];
	const dropped: Point = [values.int(60, 900), values.int(450, 520)];
	const across = values.int(20, 60);
	const tool = await openFile(file);
	await tool.run("slide.select", { slide: 3 });
	await tool.run("shape.draw", {
		shape: "Line",
		x: start[0],
		y: start[1],
		toX: end[0],
		toY: end[1],
	});
	const line = tool.state().selection.objects[0] ?? "";
	await tool.run("shape.move-end", { end: "start", x: dropped[0], y: dropped[1] });
	const [x, y] = centre(box);
	await tool.run("object.drag", { x, y, toX: x + across, toY: y, alt: true });
	expectSides(objectNamed(tool, box.name), { left: box.left + across });
	const loose = objectNamed(tool, line);
	expectPoint(loose.ends?.start, dropped, "start");
	expectPoint(loose.ends?.end, end, "end");
	expect(loose.glue?.start).toBeNull();
	const saved = await savedShape(tool, 3, line);
	expect(find(saved.xml, "p:nvCxnSpPr/p:cNvCxnSpPr/a:stCxn")).toBeUndefined();
});

test("slides.lines.freeform", async () => {
	const values = random("slides.lines.freeform");
	const [x, y, width] = [values.int(40, 200), values.int(40, 150), values.int(100, 250)];
	const triangle: Point[] = [
		[x, y],
		[x + width, y + values.int(-30, 30)],
		[x + values.int(Math.round(width * 0.2), Math.round(width * 0.8)), y + values.int(80, 200)],
	];
	const step = values.int(30, 80);
	const [from, top, depth] = [values.int(480, 600), values.int(60, 300), values.int(10, 60)];
	const scribble: Point[] = [0, 1, 2, 3].map((index) => [
		from + index * step,
		top + (index % 2) * depth,
	]);
	const tool = await openFixture("blank.pptx");
	await tool.run("shape.draw-path", { shape: "Freeform: Shape", points: triangle, closed: true });
	await tool.run("shape.draw-path", { shape: "Freeform: Scribble", points: scribble });
	expect(objectNames(slideAt(tool, 1))).toEqual(["Freeform: Shape 1", "Freeform: Scribble 2"]);
	const shape = objectNamed(tool, "Freeform: Shape 1", 1);
	expectFrame(shape, boundsOf(triangle));
	expect(shape.fill.colour?.theme).toBe("Accent 1");
	const line = objectNamed(tool, "Freeform: Scribble 2", 1);
	expectFrame(line, { left: from, top, width: 3 * step, height: depth });
	expect(line.fill.kind).toBe("none");
	const { slide } = await savedSlide(tool, 1);
	const closed = customPaths(shapeNamed(slide, "Freeform: Shape 1"));
	expect(closed.map((path) => path.closed)).toEqual([true]);
	const [outline] = closed;
	expectSamePoints(outline === undefined ? [] : corners(outline), triangle);
	const open = shapeNamed(slide, "Freeform: Scribble 2");
	expect(open.geometry).toBe("custom");
	expect(customPaths(open).some((path) => path.closed)).toBe(false);
});

test("slides.lines.curve", async () => {
	const values = random("slides.lines.curve");
	const [x, bottom, width] = [values.int(40, 400), values.int(200, 450), values.int(150, 450)];
	const through: Point[] = [
		[x, bottom],
		[
			x + values.int(Math.ceil(width / 3), Math.floor((2 * width) / 3)),
			bottom - values.int(60, 150),
		],
		[x + width, bottom + values.int(-20, 20)],
	];
	const tool = await openFixture("blank.pptx");
	await tool.run("shape.draw-path", { shape: "Curve", points: through });
	expect(objectNames(slideAt(tool, 1))).toEqual(["Freeform: Shape 1"]);
	const curve = objectNamed(tool, "Freeform: Shape 1", 1);
	expectSides(curve, { left: x, width });
	expect(curve.fill.kind).toBe("none");
	const paths = customPaths(await savedShape(tool, 1, "Freeform: Shape 1"));
	expect(paths.map((path) => path.closed)).toEqual([false]);
	const [path] = paths;
	expect(path?.segments.length).toBeGreaterThan(0);
	expect(new Set(path?.segments)).toEqual(new Set(["a:cubicBezTo"]));
	expectPoint(path?.vertices[0], through[0] ?? [0, 0], "the start");
	for (const point of through.slice(1)) {
		const nearest = (path?.vertices ?? []).find(
			(vertex) => Math.hypot(vertex[0] - point[0], vertex[1] - point[1]) <= 0.1,
		);
		expect(nearest, `a segment ending at ${point.join(",")}`).toBeDefined();
	}
});
