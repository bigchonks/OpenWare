import { expect, test } from "vitest";
import {
	expectFrame,
	find,
	newDocument,
	objectNamed,
	type Press,
	random,
	saveDocx,
	selectObjects,
} from "./support.ts";
import {
	bottomPoint,
	boundsOf,
	centre,
	corners,
	dragTo,
	draw,
	drawFrame,
	drawWith,
	expectPoint,
	expectSamePoints,
	type Frame,
	fillName,
	gluedTo,
	inShape,
	leftPoint,
	nameOfNew,
	OVAL,
	openDrawing,
	type Point,
	RECTANGLE,
	rightPoint,
	savedObject,
	savedPaths,
	topPoint,
} from "./support-shapes.ts";

/** Expects a line's or connector's ends at two points of page 1. */
function expectEnds(tool: Press, name: string, start: Point, end: Point): void {
	const { ends } = objectNamed(tool, name);
	expectPoint(ends?.start, start, "the start");
	expectPoint(ends?.end, end, "the end");
}

const BOTH = { start: RECTANGLE, end: OVAL };

test("press.lines.line", async () => {
	const values = random("press.lines.line");
	const frame: Frame = {
		left: values.int(80, 250),
		top: values.int(100, 200),
		width: values.int(60, 250),
		height: values.int(60, 200),
	};
	const from: Point = [values.int(80, 200), values.int(480, 650)];
	const across = values.int(120, 300);
	const off = values.pick([-1, 1]) * values.int(5, Math.floor(across * 0.3));
	const tool = await newDocument();
	expect(await drawFrame(tool, "Line", frame)).toBe("Straight Connector 1");
	const arrow = await drawWith(tool, {
		...{ shape: "Line Arrow", x: from[0], y: from[1] },
		...{ toX: from[0] + across, toY: from[1] + off, shift: true },
	});
	expect(arrow).toBe("Straight Arrow Connector 2");
	const corner: Point = [frame.left + frame.width, frame.top + frame.height];
	expectEnds(tool, "Straight Connector 1", [frame.left, frame.top], corner);
	expectFrame(objectNamed(tool, "Straight Connector 1"), frame);
	expect(fillName(tool, "Straight Connector 1")).toBe("none");
	expectEnds(tool, arrow, from, [from[0] + across, from[1]]);
	const docx = await saveDocx(tool);
	const line = objectNamed(docx, "Straight Connector 1");
	expect(line.graphic.name).toBe("wps:wsp");
	expect(find(line.graphic, "wps:cNvCnPr"), "wps:cNvCnPr").toBeDefined();
	expect(line.geometry).toBe("line");
	const tail = inShape(objectNamed(docx, arrow), "a:ln/a:tailEnd");
	expect(tail?.attributes.type).toBe("triangle");
});

test("press.lines.glue", async () => {
	const values = random("press.lines.glue");
	const { tool, rectangle, oval } = await openDrawing(values);
	const [start, end] = [rightPoint(rectangle), leftPoint(oval)];
	const down = values.int(30, 150);
	const connector = await draw(tool, "Connector: Elbow", start, end);
	expect(connector).toBe("Connector: Elbow 4");
	const [x, y] = centre(oval);
	await dragTo(tool, [x, y], [x, y + down]);
	expectFrame(objectNamed(tool, OVAL), { ...oval, top: oval.top + down });
	expectEnds(tool, connector, start, [end[0], end[1] + down]);
	expect(objectNamed(tool, connector).glue).toEqual(BOTH);
	const docx = await saveDocx(tool);
	expect(gluedTo(docx, connector, "a:stCxn")).toBe(RECTANGLE);
	expect(gluedTo(docx, connector, "a:endCxn")).toBe(OVAL);
});

test("press.lines.loose", async () => {
	const values = random("press.lines.loose");
	const { tool, rectangle } = await openDrawing(values);
	const end: Point = [values.int(320, 500), values.int(610, 660)];
	const dropped: Point = [values.int(80, 280), values.int(610, 740)];
	const down = values.int(20, 100);
	const line = await draw(tool, "Line", rightPoint(rectangle), end);
	expect(objectNamed(tool, line).glue).toEqual({ start: RECTANGLE, end: null });
	await selectObjects(tool, line);
	await tool.run("shape.move-end", { end: "start", x: dropped[0], y: dropped[1] });
	const [x, y] = centre(rectangle);
	await dragTo(tool, [x, y], [x, y + down]);
	expectFrame(objectNamed(tool, RECTANGLE), { ...rectangle, top: rectangle.top + down });
	expectEnds(tool, line, dropped, end);
	expect(objectNamed(tool, line).glue).toEqual({ start: null, end: null });
	expect(gluedTo(await saveDocx(tool), line, "a:stCxn")).toBeNull();
});

test("press.lines.paths", async () => {
	const values = random("press.lines.paths");
	const [x, y, width] = [values.int(80, 250), values.int(120, 250), values.int(100, 250)];
	const triangle: Point[] = [
		[x, y],
		[x + width, y + values.int(-30, 30)],
		[x + values.int(Math.round(width * 0.2), Math.round(width * 0.8)), y + values.int(80, 150)],
	];
	const [left, bottom, wide] = [values.int(80, 200), values.int(600, 720), values.int(150, 300)];
	const middle = values.int(Math.ceil(wide / 3), Math.floor((2 * wide) / 3));
	const through: Point[] = [
		[left, bottom],
		[left + middle, bottom - values.int(60, 120)],
		[left + wide, bottom + values.int(-20, 20)],
	];
	const tool = await newDocument();
	const path = (args: Record<string, unknown>) =>
		nameOfNew(tool, () => tool.run("shape.draw-path", { page: 1, ...args }));
	const closed = await path({ shape: "Freeform: Shape", points: triangle, closed: true });
	const curve = await path({ shape: "Curve", points: through });
	expect([closed, curve]).toEqual(["Freeform: Shape 1", "Freeform: Shape 2"]);
	expectFrame(objectNamed(tool, closed), boundsOf(triangle));
	expect(fillName(tool, closed)).toBe("Accent 1");
	const outline = await savedPaths(tool, closed);
	expect(outline.map((each) => each.closed)).toEqual([true]);
	expectSamePoints(outline.flatMap(corners), triangle);
	expectFrame(objectNamed(tool, curve), { left, width: wide });
	expect(fillName(tool, curve)).toBe("none");
	const [open, ...others] = await savedPaths(tool, curve);
	expect([open?.closed, others.length]).toEqual([false, 0]);
	expect(new Set(open?.segments)).toEqual(new Set(["a:cubicBezTo"]));
	for (const point of through) {
		const near = open?.vertices.some(
			(vertex) => Math.hypot(vertex[0] - point[0], vertex[1] - point[1]) <= 0.15,
		);
		expect(near, `the curve passes through ${point.join(",")}`).toBe(true);
	}
});

test("press.lines.type", async () => {
	const { tool, rectangle, oval } = await openDrawing(random("press.lines.type"));
	const line = await draw(tool, "Line", rightPoint(rectangle), leftPoint(oval));
	expect(line).toBe("Straight Connector 4");
	await selectObjects(tool, line);
	for (const [type, preset] of [
		["elbow", "bentConnector3"],
		["curved", "curvedConnector3"],
	]) {
		await tool.run("shape.connector-type", { type });
		expect((await savedObject(tool, line)).geometry).toBe(preset);
		expect(objectNamed(tool, line).glue).toEqual(BOTH);
	}
});

test("press.lines.reroute", async () => {
	const values = random("press.lines.reroute");
	const { tool, rectangle, oval } = await openDrawing(values);
	const connector = await draw(tool, "Connector: Elbow", rightPoint(rectangle), leftPoint(oval));
	// Below the rectangle and nearly centred on it, so its bottom and the oval's top are the nearest points.
	const moved: Frame = {
		...oval,
		left: rectangle.left + (rectangle.width - oval.width) / 2 + values.int(-5, 5),
		top: rectangle.top + rectangle.height + values.int(40, 90),
	};
	await dragTo(tool, centre(oval), centre(moved));
	expectFrame(objectNamed(tool, OVAL), moved);
	await selectObjects(tool, connector);
	await tool.run("shape.reroute");
	expectEnds(tool, connector, bottomPoint(rectangle), topPoint(moved));
	expect(objectNamed(tool, connector).glue).toEqual(BOTH);
});
