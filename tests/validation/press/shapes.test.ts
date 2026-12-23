import { expect, test } from "vitest";
import {
	expectFrame,
	expectNear,
	find,
	makeChapters,
	newDocument,
	objectNamed,
	objectNames,
	openFile,
	paragraphsIn,
	problemAfter,
	random,
	saveDocx,
	select,
	textAt,
} from "./support.ts";
import {
	drawFrame,
	drawWith,
	fillName,
	makeDrawing,
	OVAL,
	pageFrame,
	RECTANGLE,
	TEXT_BOX,
	textInside,
} from "./support-shapes.ts";

/** The red, green and blue of #RRGGBB, from 0 to 255. */
function channels(hex: string | undefined): number[] {
	return [1, 3, 5].map((at) => Number.parseInt((hex ?? "").slice(at, at + 2), 16));
}

test("press.shapes.drag", async () => {
	const frame = pageFrame(random("press.shapes.drag"));
	const tool = await newDocument();
	await tool.run("shape.choose", { shape: "Rectangle" });
	await tool.run("shape.draw", {
		page: 1,
		x: frame.left,
		y: frame.top,
		toX: frame.left + frame.width,
		toY: frame.top + frame.height,
	});
	expect(tool.state().selection.objects).toEqual([RECTANGLE]);
	const rectangle = objectNamed(tool, RECTANGLE);
	expectFrame(rectangle, frame);
	expect(rectangle.page).toBe(1);
	expect(rectangle.wrapping).toBe("in-front");
	expect(rectangle.anchor).toEqual({ in: null, paragraph: 1, offset: null });
	expect(textAt(tool, 1)).toBe("");
	expect(textInside(tool, RECTANGLE)).toBe("");
	expect(fillName(tool, RECTANGLE)).toBe("Accent 1");
	expect(rectangle.line.kind).toBe("solid");
	expectNear(rectangle.line.width, 1, 0.01, "the outline's width");
	const [fill, line] = [rectangle.fill, rectangle.line].map((each) => channels(each.colour?.hex));
	line?.forEach((channel, index) => {
		expect(channel, "the outline is darker than the fill").toBeLessThan(fill?.[index] ?? 0);
	});
});

test("press.shapes.saved", async () => {
	const frame = pageFrame(random("press.shapes.saved"));
	const tool = await newDocument();
	const name = await drawFrame(tool, "Rectangle", frame);
	const saved = objectNamed(await saveDocx(tool), name);
	expect(saved.xml.name).toBe("wp:anchor");
	expect(saved.anchor).toMatchObject({ in: null, paragraph: 1 });
	expect(["0", "false"]).toContain(saved.xml.attributes.behindDoc);
	expect(find(saved.xml, "wp:wrapNone"), "wp:wrapNone").toBeDefined();
	expectFrame(saved, { width: frame.width, height: frame.height });
	expect([saved.horizontal?.from, saved.vertical?.from]).toEqual(["column", "paragraph"]);
	expectNear(saved.horizontal?.offset ?? undefined, frame.left - 72, 0.1, "positionH");
	expectNear(saved.vertical?.offset ?? undefined, frame.top - 72, 0.1, "positionV");
	expect(saved.graphic.name).toBe("wps:wsp");
	expect(saved.geometry).toBe("rect");
	expect(saved.style?.fill?.colour?.value).toBe("accent1");
	expect(saved.fill).toBeNull();
});

test("press.shapes.click-lock", async () => {
	const values = random("press.shapes.click-lock");
	const at = () => ({ page: 1, x: values.int(80, 500), y: values.int(100, 700) });
	const [missed, first, second, last] = [at(), at(), at(), at()];
	const tool = await newDocument();
	const missing = (place: typeof missed) =>
		problemAfter(tool, () => tool.run("shape.draw", { ...place }));
	await tool.run("shape.choose", { shape: "Oval" });
	await tool.run("select.none");
	expect(await missing(missed)).toBe("Choose a shape first.");
	await tool.run("shape.choose", { shape: "Rectangle", lock: true });
	await tool.run("shape.draw", { ...first });
	await tool.run("shape.draw", { ...second });
	await tool.run("select.none");
	expect(await missing(last)).toBe("Choose a shape first.");
	expect(objectNames(tool)).toEqual(["Rectangle 1", "Rectangle 2"]);
	for (const [name, { x, y }] of [
		["Rectangle 1", first] as const,
		["Rectangle 2", second] as const,
	])
		expectFrame(objectNamed(tool, name), { left: x, top: y, width: 72, height: 72 });
});

test("press.shapes.modifiers", async () => {
	const values = random("press.shapes.modifiers");
	const [x, y] = [values.int(80, 250), values.int(100, 180)];
	const side = values.int(100, 220);
	const other = values.int(20, side - 20);
	const [across, down] = values.shuffle([side, other]);
	const [middle, height] = [values.int(250, 400), values.int(550, 650)];
	const [halfWidth, halfHeight] = [values.int(20, 120), values.int(20, 100)];
	const tool = await newDocument();
	const oval = { x, y, toX: x + (across ?? 0), toY: y + (down ?? 0) };
	expect(await drawWith(tool, { shape: "Oval", ...oval, shift: true })).toBe("Oval 1");
	const rectangle = { x: middle, y: height, toX: middle + halfWidth, toY: height + halfHeight };
	expect(await drawWith(tool, { shape: "Rectangle", ...rectangle, ctrl: true })).toBe(
		"Rectangle 2",
	);
	expectFrame(objectNamed(tool, "Oval 1"), { left: x, top: y, width: side, height: side });
	expectFrame(objectNamed(tool, "Rectangle 2"), {
		left: middle - halfWidth,
		top: height - halfHeight,
		width: 2 * halfWidth,
		height: 2 * halfHeight,
	});
});

/** The gallery's name of each shape, the start of its objects' names and its preset. */
const PRESETS = [
	["Isosceles Triangle", "Isosceles Triangle", "triangle"],
	["Arrow: Right", "Arrow: Right", "rightArrow"],
	["Plus Sign", "Plus Sign", "mathPlus"],
	["Flowchart: Decision", "Flowchart: Decision", "flowChartDecision"],
	["Star: 5 Points", "Star: 5 Points", "star5"],
	["Speech Bubble: Rectangle", "Speech Bubble: Rectangle", "wedgeRectCallout"],
	["Line", "Straight Connector", "line"],
] as const;

test("press.shapes.presets", async () => {
	const values = random("press.shapes.presets");
	const order = values.shuffle(PRESETS);
	const names = order.map(([, name], index) => `${name} ${index + 4}`);
	const [x, y] = [values.int(80, 450), values.int(600, 740)];
	const tool = await openFile(makeDrawing(values).file);
	for (const [shape] of order) {
		await tool.run("shape.choose", { shape });
		await tool.run("shape.draw", { page: 1, x, y });
	}
	expect(objectNames(tool)).toEqual([RECTANGLE, OVAL, TEXT_BOX, ...names]);
	const docx = await saveDocx(tool);
	expect(names.map((name) => objectNamed(docx, name).geometry)).toEqual(
		order.map(([, , preset]) => preset),
	);
});

test("press.shapes.anchor", async () => {
	const values = random("press.shapes.anchor");
	const book = makeChapters(values);
	const page = values.int(2, book.count - 1);
	const last = 4 * page;
	const tool = await openFile(book.file);
	await tool.run("shape.draw", {
		shape: "Rectangle",
		page,
		x: values.int(80, 450),
		y: values.int(650, 740),
	});
	const rectangle = objectNamed(tool, "Rectangle 1");
	expect(rectangle.page).toBe(page);
	expect(rectangle.anchor).toEqual({ in: null, paragraph: last, offset: null });
	expect(textAt(tool, last)).toBe(book.paragraph(last).text);
	await select(tool, { paragraph: last, start: 0, to: last + 1, end: 0 });
	await tool.run("text.delete");
	expect(paragraphsIn(tool)).toHaveLength(4 * book.count - 1);
	expect(textAt(tool, last)).toBe(book.paragraph(last + 1).text);
	expect(objectNames(tool)).toEqual([]);
});
