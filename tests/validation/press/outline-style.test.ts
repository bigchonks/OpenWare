import { expect, test } from "vitest";
import {
	dialogSettings,
	expectNear,
	expectSettings,
	find,
	objectNamed,
	random,
	saveDocx,
	selectObjects,
} from "./support.ts";
import {
	byLocalName,
	colourName,
	draw,
	fillName,
	inShape,
	openDrawing,
	RECTANGLE,
	SHARE,
	savedObject,
	TEXT_BOX,
	textInside,
	withLine,
} from "./support-shapes.ts";

const WEIGHTS = [0.25, 0.5, 0.75, 1.5, 2.25, 3, 4.5, 6];

test("press.outline-style.colour-weight", async () => {
	const values = random("press.outline-style.colour-weight");
	const [accent, weight] = [values.int(1, 6), values.pick(WEIGHTS)];
	const { tool } = await openDrawing(values, RECTANGLE);
	const { fill } = objectNamed(tool, RECTANGLE);
	await tool.run("shape.outline", { colour: `Accent ${accent}` });
	await tool.run("shape.line", { width: weight });
	const { line } = await savedObject(tool, RECTANGLE);
	expectNear(line?.width ?? undefined, weight, 0.001, "a:ln's w in points");
	expect(line?.fill?.kind).toBe("solid");
	expect(colourName(line?.fill?.colour)).toBe(`accent${accent}`);
	expect(objectNamed(tool, RECTANGLE).fill).toEqual(fill);
});

const DASHES = [
	["square-dot", "sysDash"],
	["dash", "dash"],
	["dash-dot", "dashDot"],
	["long-dash", "lgDash"],
	["long-dash-dot", "lgDashDot"],
	["long-dash-dot-dot", "lgDashDotDot"],
] as const;
const SKETCHES = [
	["curved", "lineSketchCurved"],
	["freehand", "lineSketchFreehand"],
	["scribble", "lineSketchScribble"],
] as const;

test("press.outline-style.dash-sketch", async () => {
	const values = random("press.outline-style.dash-sketch");
	const [dash, preset] = values.pick(DASHES);
	const [sketch, type] = values.pick(SKETCHES);
	const { tool } = await openDrawing(values, RECTANGLE);
	await tool.run("shape.line", { dash });
	await tool.run("shape.line", { sketch });
	const { line } = await savedObject(tool, RECTANGLE);
	expect(line?.dash).toBe(preset);
	const [sketched] = byLocalName(find(line?.xml, "a:extLst"), "lineSketchStyleProps");
	expect(sketched, "a lineSketchStyleProps extension").toBeDefined();
	expect(byLocalName(sketched, type), type).toHaveLength(1);
});

const ARROWS = [
	["arrow", "triangle"],
	["open-arrow", "arrow"],
	["stealth-arrow", "stealth"],
	["diamond-arrow", "diamond"],
	["oval-arrow", "oval"],
] as const;
const SIZES = [
	["small", "sm"],
	["medium", "med"],
	["large", "lg"],
] as const;

test("press.outline-style.arrows", async () => {
	const values = random("press.outline-style.arrows");
	const [[endType, tail], [beginType, head]] = [values.pick(ARROWS), values.pick(ARROWS)];
	const [[endWidth, w], [endLength, len]] = [values.pick(SIZES), values.pick(SIZES)];
	const [x, y] = [values.int(80, 200), values.int(610, 740)];
	const { tool } = await openDrawing(values);
	const line = await draw(tool, "Line", [x, y], [x + values.int(100, 300), y]);
	await selectObjects(tool, line);
	await tool.run("shape.line", { endType, endWidth, endLength, beginType });
	await selectObjects(tool, RECTANGLE);
	await tool.run("shape.line", { endType: "arrow" }).catch(() => undefined);
	const docx = await saveDocx(tool);
	const end = (name: string, which: string) =>
		inShape(objectNamed(docx, name), `a:ln/${which}`)?.attributes;
	const tailEnd = end(line, "a:tailEnd");
	expect([tailEnd?.type, tailEnd?.w ?? "med", tailEnd?.len ?? "med"]).toEqual([tail, w, len]);
	expect(end(line, "a:headEnd")?.type).toBe(head);
	expect(end(RECTANGLE, "a:tailEnd")?.type ?? "none", "the rectangle's arrow").toBe("none");
});

const COMPOUNDS = [
	["double", "dbl"],
	["thick-thin", "thickThin"],
	["thin-thick", "thinThick"],
	["triple", "tri"],
] as const;
const CAPS = [
	["square", "sq"],
	["round", "rnd"],
] as const;
const JOINS = [
	["round", "a:round"],
	["bevel", "a:bevel"],
] as const;

test("press.outline-style.pane", async () => {
	const values = random("press.outline-style.pane");
	const width = values.int(8, 80) / 4;
	const [compound, cmpd] = values.pick(COMPOUNDS);
	const [[cap, saved], [join, element]] = [values.pick(CAPS), values.pick(JOINS)];
	const { tool } = await openDrawing(values, RECTANGLE);
	await tool.run("shape.line", { width, compound, cap, join });
	const { line } = await savedObject(tool, RECTANGLE);
	expectNear(line?.width ?? undefined, width, 0.001, "a:ln's w in points");
	expect([line?.xml.attributes.cmpd, line?.xml.attributes.cap]).toEqual([cmpd, saved]);
	expect(find(line?.xml, element), `${element} join`).toBeDefined();
});

test("press.outline-style.none", async () => {
	const values = random("press.outline-style.none");
	const transparency = values.int(5, 95);
	const { tool, note } = await openDrawing(values, TEXT_BOX);
	await tool.run("shape.outline", { transparency });
	const first = (await savedObject(tool, TEXT_BOX)).line?.fill?.colour;
	expect(colourName(first)).toBe("tx1");
	expectNear(first?.mods.alpha, (100 - transparency) * 1000, SHARE, "the outline's alpha");
	await tool.run("shape.no-outline");
	expect((await savedObject(tool, TEXT_BOX)).line?.fill?.kind).toBe("none");
	expect(fillName(tool, TEXT_BOX)).toBe("none");
	expect(textInside(tool, TEXT_BOX)).toBe(note);
});

test("press.outline-style.settings", async () => {
	const { tool } = await withLine(random("press.outline-style.settings"));
	await expectSettings(tool, "press.outline-style");
	expect((await dialogSettings(tool, "shape.outline")).transparency).toBe(0);
	expect(await dialogSettings(tool, "shape.line")).toMatchObject({
		compound: "single",
		dash: "solid",
		cap: "flat",
		join: "miter",
	});
});
