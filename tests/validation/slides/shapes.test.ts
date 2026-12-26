import { expect, test } from "vitest";
import {
	expectFrame,
	expectNear,
	objectNamed,
	objectNames,
	openFixture,
	random,
	shapeNamed,
	slideAt,
	TOLERANCE,
	textOf,
	word,
} from "./support.ts";
import { expectSides, savedShape, savedSlide } from "./support-shapes.ts";

test("slides.shapes.drag", async () => {
	const values = random("slides.shapes.drag");
	const frame = {
		left: values.int(20, 400),
		top: values.int(20, 250),
		width: values.int(40, 400),
		height: values.int(40, 250),
	};
	const tool = await openFixture("blank.pptx");
	await tool.run("shape.choose", { shape: "Rectangle" });
	await tool.run("shape.draw", {
		x: frame.left,
		y: frame.top,
		toX: frame.left + frame.width,
		toY: frame.top + frame.height,
	});
	expect(tool.state().selection.objects).toEqual(["Rectangle 1"]);
	const rectangle = objectNamed(tool, "Rectangle 1", 1);
	expectFrame(rectangle, frame);
	expect(textOf(rectangle)).toBe("");
	expect(rectangle.fill.kind).toBe("solid");
	expect(rectangle.fill.colour?.theme).toBe("Accent 1");
	const saved = await savedShape(tool, 1, "Rectangle 1");
	expect(saved.geometry).toBe("rect");
	expect(saved.style?.fill?.colour?.value).toBe("accent1");
	expect(saved.fill).toBeNull();
});

test("slides.shapes.click", async () => {
	const values = random("slides.shapes.click");
	const missed = { x: values.int(20, 400), y: values.int(20, 200) };
	const clicked = { x: values.int(450, 860), y: values.int(250, 440) };
	const tool = await openFixture("blank.pptx");
	await tool.run("shape.choose", { shape: "Oval" });
	await tool.run("select.none");
	await tool.run("shape.draw", missed).catch(() => undefined);
	expect(slideAt(tool, 1).objects).toEqual([]);
	await tool.run("shape.choose", { shape: "Rectangle" });
	await tool.run("shape.draw", clicked);
	expect(objectNames(slideAt(tool, 1))).toEqual(["Rectangle 1"]);
	expectFrame(objectNamed(tool, "Rectangle 1", 1), {
		left: clicked.x,
		top: clicked.y,
		width: 72,
		height: 72,
	});
});

test("slides.shapes.modifiers", async () => {
	const values = random("slides.shapes.modifiers");
	const [x, y] = [values.int(40, 300), values.int(40, 200)];
	const side = values.int(100, 250);
	const other = values.int(20, side - 20);
	const [dx, dy] = values.pick([true, false]) ? [side, other] : [other, side];
	const centre = { x: values.int(500, 800), y: values.int(150, 400) };
	const [halfWidth, halfHeight] = [values.int(20, 120), values.int(20, 100)];
	const tool = await openFixture("blank.pptx");
	await tool.run("shape.draw", { shape: "Oval", x, y, toX: x + dx, toY: y + dy, shift: true });
	await tool.run("shape.draw", {
		shape: "Rectangle",
		...centre,
		toX: centre.x + halfWidth,
		toY: centre.y + halfHeight,
		ctrl: true,
	});
	expect(objectNames(slideAt(tool, 1))).toEqual(["Oval 1", "Rectangle 2"]);
	expectFrame(objectNamed(tool, "Oval 1", 1), { left: x, top: y, width: side, height: side });
	expectFrame(objectNamed(tool, "Rectangle 2", 1), {
		left: centre.x - halfWidth,
		top: centre.y - halfHeight,
		width: 2 * halfWidth,
		height: 2 * halfHeight,
	});
});

const PRESETS = [
	["Rectangle: Rounded Corners", "roundRect"],
	["Isosceles Triangle", "triangle"],
	["Arrow: Right", "rightArrow"],
	["Plus Sign", "mathPlus"],
	["Flowchart: Decision", "flowChartDecision"],
	["Star: 5 Points", "star5"],
	["Speech Bubble: Rectangle", "wedgeRectCallout"],
] as const;

test("slides.shapes.presets", async () => {
	const values = random("slides.shapes.presets");
	const order = values.shuffle(PRESETS);
	const [x, y] = [values.int(20, 860), values.int(20, 440)];
	const tool = await openFixture("blank.pptx");
	for (const [shape] of order) {
		await tool.run("shape.choose", { shape });
		await tool.run("shape.draw", { x, y });
	}
	const { shapes } = (await savedSlide(tool, 1)).slide;
	expect(shapes.map((shape) => shape.geometry)).toEqual(order.map(([, preset]) => preset));
	for (const shape of shapes) expectFrame(shape, { left: x, top: y, width: 72, height: 72 });
});

test("slides.shapes.text-box", async () => {
	const values = random("slides.shapes.text-box");
	const typed = word(values);
	const clicked = { x: values.int(40, 400), y: values.int(40, 150) };
	const dragged = {
		left: values.int(40, 500),
		top: values.int(250, 450),
		width: values.int(150, 400),
	};
	const tool = await openFixture("blank.pptx");
	await tool.run("shape.choose", { shape: "Text Box" });
	await tool.run("shape.draw", clicked);
	await tool.run("text.edit");
	await tool.run("text.type", { text: typed });
	await tool.run("shape.choose", { shape: "Text Box" });
	await tool.run("shape.draw", {
		x: dragged.left,
		y: dragged.top,
		toX: dragged.left + dragged.width,
		toY: dragged.top + 20,
	});
	const first = objectNamed(tool, "TextBox 1", 1);
	expectSides(first, { left: clicked.x, top: clicked.y });
	expect(textOf(first)).toBe(typed);
	expect(first.text?.paragraphs[0]?.runs[0]?.size).toBe(18);
	expect([first.fill.kind, first.line.kind]).toEqual(["none", "none"]);
	expectSides(objectNamed(tool, "TextBox 2", 1), dragged);
	const { slide } = await savedSlide(tool, 1);
	const [one, two] = ["TextBox 1", "TextBox 2"].map((name) => shapeNamed(slide, name).text);
	expect(one?.body.wrap).toBe("none");
	expect(one?.autofit).toBe("shape");
	expect(two?.body.wrap ?? "square").toBe("square");
	expect(two?.autofit).toBe("shape");
});

const NAMED = {
	Rectangle: "Rectangle",
	Oval: "Oval",
	"Arrow: Right": "Arrow: Right",
	Line: "Straight Connector",
	"Text Box": "TextBox",
} as const;

test("slides.shapes.names", async () => {
	const values = random("slides.shapes.names");
	const order = values.shuffle(Object.keys(NAMED) as (keyof typeof NAMED)[]);
	const tool = await openFixture("blank.pptx");
	for (const [index, shape] of order.entries()) {
		await tool.run("shape.choose", { shape });
		await tool.run("shape.draw", {
			x: 60 + index * 170 + values.int(0, 60),
			y: values.int(100, 400),
		});
		if (shape !== "Text Box") continue;
		await tool.run("text.edit");
		await tool.run("text.type", { text: word(values) });
	}
	expect(objectNames(slideAt(tool, 1))).toEqual(
		order.map((shape, index) => `${NAMED[shape]} ${index + 1}`),
	);
	const line = objectNamed(tool, `Straight Connector ${order.indexOf("Line") + 1}`, 1);
	expectNear(Math.hypot(line.width, line.height), 72, TOLERANCE.length, "the line's length");
});
