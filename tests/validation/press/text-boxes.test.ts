import { expect, test } from "vitest";
import {
	dialogSettings,
	expectCursor,
	expectFrame,
	expectNear,
	expectSettings,
	newDocument,
	objectNamed,
	paragraphAt,
	paragraphsIn,
	placeAtEnd,
	problemAfter,
	random,
	runsBetween,
	saveDocx,
	selectObjects,
	stylesIn,
	TOLERANCE,
	textAt,
	textsIn,
	word,
} from "./support.ts";
import {
	colourName,
	draw,
	EMU,
	EMU_PER_POINT,
	expectDisabled,
	inBody,
	numberIn,
	openDrawing,
	pageFrame,
	RECTANGLE,
	savedObject,
	TEXT_BOX,
	textInside,
} from "./support-shapes.ts";

test("press.text-boxes.draw", async () => {
	const values = random("press.text-boxes.draw");
	const [frame, typed] = [pageFrame(values), word(values)];
	const tool = await newDocument();
	await tool.run("shape.choose", { shape: "Text Box" });
	await tool.run("shape.draw", {
		page: 1,
		x: frame.left,
		y: frame.top,
		toX: frame.left + frame.width,
		toY: frame.top + frame.height,
	});
	await tool.run("text.type", { text: typed });
	const box = objectNamed(tool, "Text Box 1");
	expectFrame(box, frame);
	expect(box.wrapping).toBe("in-front");
	expect(textsIn(tool, { object: "Text Box 1" })).toEqual([typed]);
	expect(stylesIn(tool, { object: "Text Box 1" })).toEqual(["Normal"]);
	expect(textsIn(tool)).toEqual([""]);
	const docx = await saveDocx(tool);
	const saved = objectNamed(docx, "Text Box 1");
	expect(saved.kind, "txBox 1").toBe("text-box");
	expect([saved.fill?.kind, colourName(saved.fill?.colour)]).toEqual(["solid", "bg1"]);
	expectNear(saved.line?.width ?? undefined, 0.5, 0.01, "a:ln's w in points");
	expect(textsIn(docx, { object: "Text Box 1" })).toEqual([typed]);
});

test("press.text-boxes.simple", async () => {
	const typed = word(random("press.text-boxes.simple"));
	const tool = await newDocument();
	await tool.run("insert.text-box", { design: "Simple Text Box" });
	await tool.run("text.type", { text: typed });
	expect(textInside(tool, "Text Box 1")).toBe(typed);
	const box = objectNamed(tool, "Text Box 1");
	expect(box.page).toBe(1);
	expect(box.anchor.offset, "it floats").toBeNull();
	expectNear(box.width, 180.5, TOLERANCE.about, "its width");
	expectNear(box.left + box.width / 2, 595.3 / 2, TOLERANCE.about, "its centre");
	const saved = await savedObject(tool, "Text Box 1");
	expect(saved.xml.name).toBe("wp:anchor");
	expect([saved.horizontal?.from, saved.horizontal?.align]).toEqual(["margin", "center"]);
	expect(saved.wrapping).toBe("square");
	expect(inBody(saved, "a:spAutoFit"), "a:spAutoFit").toBeDefined();
});

test("press.text-boxes.shape-text", async () => {
	const values = random("press.text-boxes.shape-text");
	const { tool, note } = await openDrawing(values, RECTANGLE);
	const typed = word(values, [note]);
	const inside = { object: RECTANGLE };
	await tool.run("shape.edit-text");
	await tool.run("text.type", { text: typed });
	expect(textsIn(tool, inside)).toEqual([typed]);
	const paragraph = paragraphAt(tool, 1, inside);
	expect(paragraph.align).toBe("centre");
	for (const run of runsBetween(paragraph, 0, typed.length))
		expect(run.colour.theme).toBe("Background 1");
	expectCursor(tool, 1, typed.length, inside);
	expectDisabled(tool, "insert.text-box");
	expect((await savedObject(tool, RECTANGLE)).body.anchor).toBe("ctr");
});

test("press.text-boxes.resize-to-fit", async () => {
	const { tool, box } = await openDrawing(random("press.text-boxes.resize-to-fit"), TEXT_BOX);
	const fits = async () => {
		const saved = await savedObject(tool, TEXT_BOX);
		expect(inBody(saved, "a:spAutoFit"), "a:spAutoFit").toBeDefined();
		const { left, top, width } = box;
		expectFrame(objectNamed(tool, TEXT_BOX), { left, top, width });
		return objectNamed(tool, TEXT_BOX).height;
	};
	await tool.run("shape.text-box", { resizeToFit: true });
	expect(await fits()).toBeLessThan(box.height);
	await placeAtEnd(tool, 1, { object: TEXT_BOX });
	for (let pressed = 0; pressed < 5; pressed++) await tool.run("text.type", { text: "\n" });
	expect(paragraphsIn(tool, { object: TEXT_BOX })).toHaveLength(6);
	expect(await fits()).toBeGreaterThan(box.height);
});

const DIRECTIONS = [
	["rotate-90", "vert"],
	["rotate-270", "vert270"],
] as const;
const ANCHORS = [
	["middle", "ctr"],
	["bottom", "b"],
] as const;

test("press.text-boxes.layout", async () => {
	const values = random("press.text-boxes.layout");
	const [direction, vert] = values.pick(DIRECTIONS);
	const [alignment, anchor] = values.pick(ANCHORS);
	const [left, top] = [values.int(0, 30), values.int(5, 30)];
	const { tool } = await openDrawing(values, TEXT_BOX);
	await tool.run("shape.text-direction", { direction });
	await tool.run("shape.align-text", { alignment });
	await tool.run("shape.text-box", { left, top, wrapText: false });
	const problem = await problemAfter(tool, () =>
		tool.run("shape.text-box", { left: values.int(1585, 5000) }),
	);
	expect(problem).toBe("The margin must be between 0 pt and 1584 pt.");
	const { body } = await savedObject(tool, TEXT_BOX);
	expect([body.vert, body.anchor, body.wrap]).toEqual([vert, anchor, "none"]);
	const margins = { lIns: left, tIns: top, rIns: 7.2, bIns: 3.6 };
	const absent: Record<string, number> = { lIns: 7.2, tIns: 3.6, rIns: 7.2, bIns: 3.6 };
	for (const [name, points] of Object.entries(margins)) {
		const written = body[name] === undefined ? undefined : Number(body[name]);
		const actual = written ?? (absent[name] ?? 0) * EMU_PER_POINT;
		expectNear(actual, points * EMU_PER_POINT, EMU, name);
	}
});

test("press.text-boxes.settings", async () => {
	const tool = await newDocument();
	const name = await draw(tool, "Rectangle", [100, 200]);
	await tool.run("shape.edit-text");
	await tool.run("text.type", { text: "A" });
	await selectObjects(tool, name);
	await expectSettings(tool, "press.text-boxes");
	expect((await dialogSettings(tool, "shape.align-text")).alignment).toBe("middle");
	expect((await dialogSettings(tool, "shape.text-direction")).direction).toBe("horizontal");
	const section = await dialogSettings(tool, "shape.text-box");
	const margins = { left: 7.2, right: 7.2, top: 3.6, bottom: 3.6 };
	for (const [side, points] of Object.entries(margins))
		expectNear(numberIn(section, side), points, 0.01, side);
	expect([section.wrapText, section.resizeToFit, section.noRotate]).toEqual([true, false, false]);
	expect(textAt(tool, 1, { object: name })).toBe("A");
});
