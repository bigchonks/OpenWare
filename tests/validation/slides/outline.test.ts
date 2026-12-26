import { expect, test } from "vitest";
import {
	dialogSettings,
	expectNear,
	find,
	makeDeck,
	objectNamed,
	openFile,
	openFixture,
	random,
	selectObjects,
	shapeNamed,
} from "./support.ts";
import { byLocalName, drawFrame, savedShape, savedSlide } from "./support-shapes.ts";

/** A seeded deck shaped like deck.pptx, open with its first shape, the box, selected on slide 3. */
async function withBox(id: string) {
	const values = random(id);
	const deck = makeDeck(values);
	const box = deck.shapes[0]?.name ?? "";
	const tool = await openFile(deck.file);
	await selectObjects(tool, 3, box);
	return { values, tool, box };
}

/** A line drawn across blank.pptx's slide, selected, and its name. */
async function withLine(id: string) {
	const values = random(id);
	const [x, y] = [values.int(40, 400), values.int(40, 300)];
	const tool = await openFixture("blank.pptx");
	await tool.run("shape.draw", { shape: "Line", x, y, toX: x + values.int(100, 500), toY: y });
	return { values, tool, line: tool.state().selection.objects[0] ?? "" };
}

const WEIGHTS = [0.25, 0.5, 0.75, 1, 1.5, 2.25, 3, 4.5, 6];

test("slides.outline.colour-weight", async () => {
	const { values, tool, box } = await withBox("slides.outline.colour-weight");
	const accent = values.int(1, 6);
	const weight = values.pick(WEIGHTS);
	const fill = objectNamed(tool, box, 3).fill;
	await tool.run("shape.outline", { colour: `Accent ${accent}` });
	await tool.run("shape.line", { width: weight });
	const { line } = await savedShape(tool, 3, box);
	expectNear(line?.width ?? undefined, weight, 0.001, "the outline's width in points");
	expect(line?.fill?.kind).toBe("solid");
	expect([line?.fill?.colour?.kind, line?.fill?.colour?.value]).toEqual([
		"scheme",
		`accent${accent}`,
	]);
	expect(objectNamed(tool, box, 3).fill).toEqual(fill);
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

const SKETCHY = "http://schemas.microsoft.com/office/drawing/2018/sketchyshapes";

test("slides.outline.dash-sketch", async () => {
	const { values, tool, box } = await withBox("slides.outline.dash-sketch");
	const [dash, preset] = values.pick(DASHES);
	const [sketch, type] = values.pick(SKETCHES);
	await tool.run("shape.line", { dash });
	await tool.run("shape.line", { sketch });
	const { pptx, slide } = await savedSlide(tool, 3);
	const { line } = shapeNamed(slide, box);
	expect(line?.dash).toBe(preset);
	const [props] = byLocalName(find(line?.xml, "a:extLst"), "lineSketchStyleProps");
	expect(props, "a lineSketchStyleProps extension").toBeDefined();
	const [kind] = byLocalName(props, "type");
	expect(kind?.children.map((child) => child.name.slice(child.name.indexOf(":") + 1))).toEqual([
		type,
	]);
	expect(pptx.text(slide.path)).toContain(SKETCHY);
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

test("slides.outline.arrows", async () => {
	const { values, tool, line } = await withLine("slides.outline.arrows");
	const [[endType, tail], [beginType, head]] = [values.pick(ARROWS), values.pick(ARROWS)];
	const [[endWidth, w], [endLength, len]] = [values.pick(SIZES), values.pick(SIZES)];
	await tool.run("shape.line", { endType, endWidth, endLength, beginType });
	const frame = { left: values.int(40, 400), top: values.int(360, 440), width: 120, height: 80 };
	const rectangle = await drawFrame(tool, "Rectangle", frame);
	await tool.run("shape.line", { endType: "arrow" }).catch(() => undefined);
	const { slide } = await savedSlide(tool, 1);
	const ln = find(shapeNamed(slide, line).xml, "p:spPr/a:ln");
	const tailEnd = find(ln, "a:tailEnd")?.attributes;
	expect([tailEnd?.type, tailEnd?.w ?? "med", tailEnd?.len ?? "med"]).toEqual([tail, w, len]);
	expect(find(ln, "a:headEnd")?.attributes.type).toBe(head);
	const outline = find(shapeNamed(slide, rectangle).xml, "p:spPr/a:ln");
	expect(find(outline, "a:tailEnd")?.attributes.type ?? "none", "the rectangle's arrow").toBe(
		"none",
	);
});

const COMPOUNDS = [
	["double", "dbl"],
	["thick-thin", "thickThin"],
	["thin-thick", "thinThick"],
	["triple", "tri"],
] as const;

test("slides.outline.pane", async () => {
	const { values, tool, box } = await withBox("slides.outline.pane");
	const width = values.int(4, 80) / 4;
	const [compound, cmpd] = values.pick(COMPOUNDS);
	const [cap, rnd] = values.pick([
		["square", "sq"],
		["round", "rnd"],
	] as const);
	const [join, element] = values.pick([
		["round", "a:round"],
		["bevel", "a:bevel"],
	] as const);
	await tool.run("shape.line", { width, compound, cap, join });
	const { line } = await savedShape(tool, 3, box);
	expectNear(line?.width ?? undefined, width, 0.001, "the outline's width in points");
	expect([line?.xml.attributes.cmpd, line?.xml.attributes.cap]).toEqual([cmpd, rnd]);
	expect(find(line?.xml, element), `${element} join`).toBeDefined();
});

test("slides.outline.none", async () => {
	const { values, tool, box } = await withBox("slides.outline.none");
	const accent = values.int(1, 6);
	const transparency = values.int(5, 95);
	await tool.run("shape.outline", { colour: `Accent ${accent}` });
	await tool.run("shape.outline", { transparency });
	const first = (await savedShape(tool, 3, box)).line;
	expect(first?.fill?.colour?.value).toBe(`accent${accent}`);
	expect(first?.fill?.colour?.mods.alpha).toBe((100 - transparency) * 1000);
	const fill = objectNamed(tool, box, 3).fill;
	await tool.run("shape.no-outline");
	const last = (await savedShape(tool, 3, box)).line;
	expect(last?.fill?.kind).toBe("none");
	expect(objectNamed(tool, box, 3).fill).toEqual(fill);
	await tool.run("select.none");
	expect(tool.state().disabled).toEqual(
		expect.arrayContaining(["shape.outline", "shape.no-outline"]),
	);
});

/** shape.line's settings with the defaults the spec lists, and the other values each allows. */
const LINE_SETTINGS: Record<string, { default: string; options: readonly string[] }> = {
	compound: {
		default: "single",
		options: ["single", "double", "thick-thin", "thin-thick", "triple"],
	},
	dash: {
		default: "solid",
		options: ["solid", "round-dot", ...DASHES.map(([dash]) => dash)],
	},
	cap: { default: "flat", options: ["square", "round", "flat"] },
	join: { default: "miter", options: ["round", "bevel", "miter"] },
	sketch: { default: "none", options: ["none", "curved", "freehand", "scribble"] },
	beginType: { default: "none", options: ARROWS.map(([type]) => type) },
	beginWidth: { default: "medium", options: SIZES.map(([size]) => size) },
	beginLength: { default: "medium", options: SIZES.map(([size]) => size) },
	endType: { default: "none", options: ARROWS.map(([type]) => type) },
	endWidth: { default: "medium", options: SIZES.map(([size]) => size) },
	endLength: { default: "medium", options: SIZES.map(([size]) => size) },
};

test("slides.outline.settings", async () => {
	const { values, tool } = await withLine("slides.outline.settings");
	const opened = await dialogSettings(tool, "shape.line");
	for (const [name, setting] of Object.entries(LINE_SETTINGS)) {
		expect(opened[name], `shape.line opens with ${name}`).toBe(setting.default);
		const other = values.pick(setting.options.filter((option) => option !== setting.default));
		const shown = await dialogSettings(tool, "shape.line", { [name]: other });
		expect(shown[name], `shape.line shows ${name} set to ${other}`).toBe(other);
	}
});
