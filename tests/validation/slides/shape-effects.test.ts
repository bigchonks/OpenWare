import { expect, test } from "vitest";
import {
	dialogSettings,
	expectNear,
	find,
	openFixture,
	random,
	type Slides,
	savePptx,
	selectObjects,
	shapeNamed,
	TOLERANCE,
} from "./support.ts";
import {
	ANGLE,
	colourOf,
	EMU,
	EMU_PER_POINT,
	expectAttribute,
	expectScheme,
	isBlack,
	numberIn,
} from "./support-arrange.ts";

// The presets' values are the tool's own whatever the shape, so these tests keep deck.pptx's Box.

async function boxEffects(tool: Slides) {
	const pptx = await savePptx(tool);
	const slide = pptx.slides[2];
	if (slide === undefined) throw new Error("The saved presentation has no slide 3");
	const box = shapeNamed(slide, "Box");
	return { box, effects: find(box.xml, "p:spPr/a:effectLst") };
}

test("slides.shape-effects.shadow", async () => {
	const tool = await openFixture();
	await selectObjects(tool, 3, "Box");
	await tool.run("shape.shadow", { preset: "Offset: Bottom Right" });
	const { effects } = await boxEffects(tool);
	const shadow = find(effects, "a:outerShdw");
	expectAttribute(shadow, "blurRad", 50_800, { tolerance: EMU });
	expectAttribute(shadow, "dist", 38_100, { tolerance: EMU });
	expectAttribute(shadow, "dir", 2_700_000, { tolerance: ANGLE });
	const colour = colourOf(shadow);
	expect(isBlack(colour), `the shadow's colour, ${JSON.stringify(colour)}`).toBe(true);
	expectNear(colour?.mods.alpha, 40_000, 100, "the shadow's alpha");
	const pane = await dialogSettings(tool, "shape.shadow");
	expectNear(numberIn(pane, "transparency"), 60, TOLERANCE.length, "Transparency");
	expectNear(numberIn(pane, "size"), 100, TOLERANCE.length, "Size");
	expectNear(numberIn(pane, "blur"), 4, TOLERANCE.length, "Blur");
	expectNear(numberIn(pane, "angle"), 45, TOLERANCE.length, "Angle");
	expectNear(numberIn(pane, "distance"), 3, TOLERANCE.length, "Distance");
});

test("slides.shape-effects.shadow-settings", async () => {
	const values = random("slides.shape-effects.shadow-settings");
	const accent = values.int(2, 6);
	const angle = values.pick([values.int(1, 44), values.int(46, 359)]);
	const distance = values.pick([values.int(1, 2), values.int(4, 200)]);
	const tool = await openFixture();
	await selectObjects(tool, 3, "Box");
	await tool.run("shape.shadow", { preset: "Offset: Bottom Right" });
	await tool.run("shape.shadow", { colour: `Accent ${accent}`, angle, distance });
	const shadow = find((await boxEffects(tool)).effects, "a:outerShdw");
	expectAttribute(shadow, "dir", angle * 60_000, { tolerance: ANGLE });
	expectAttribute(shadow, "dist", distance * EMU_PER_POINT, { tolerance: EMU });
	expectScheme(shadow, `accent${accent}`);
	expectAttribute(shadow, "blurRad", 50_800, { tolerance: EMU });
});

test("slides.shape-effects.reflection", async () => {
	const tool = await openFixture();
	await selectObjects(tool, 3, "Box");
	await tool.run("shape.reflection", { preset: "Half Reflection: Touching" });
	const reflection = find((await boxEffects(tool)).effects, "a:reflection");
	expectAttribute(reflection, "stA", 50_000, { tolerance: 100, absent: 100_000 });
	expectAttribute(reflection, "endPos", 55_000, { tolerance: 100, absent: 100_000 });
	expectAttribute(reflection, "dist", 0, { tolerance: EMU, absent: 0 });
	expectAttribute(reflection, "blurRad", 6_350, { tolerance: EMU, absent: 0 });
	expectAttribute(reflection, "dir", 5_400_000, { tolerance: ANGLE, absent: 0 });
	expectAttribute(reflection, "sy", -100_000, { tolerance: 100, absent: 100_000 });
});

test("slides.shape-effects.glow", async () => {
	const tool = await openFixture();
	await selectObjects(tool, 3, "Box");
	await tool.run("shape.glow", { preset: "Glow: 5 pt; Accent colour 1" });
	const glow = find((await boxEffects(tool)).effects, "a:glow");
	expectAttribute(glow, "rad", 63_500, { tolerance: EMU, absent: 0 });
	expectScheme(glow, "accent1", { alpha: 40_000 });
});

test("slides.shape-effects.soft-edges", async () => {
	const tool = await openFixture();
	await selectObjects(tool, 3, "Box");
	await tool.run("shape.soft-edges", { size: 10 });
	const soft = find((await boxEffects(tool)).effects, "a:softEdge");
	expectAttribute(soft, "rad", 127_000, { tolerance: EMU });
	await tool.run("shape.soft-edges", { size: 0 });
	const { box } = await boxEffects(tool);
	expect(box.effects).not.toContain("a:softEdge");
});

test("slides.shape-effects.no-shadow", async () => {
	const tool = await openFixture();
	await selectObjects(tool, 3, "Box");
	await tool.run("shape.shadow", { preset: "Offset: Bottom Right" });
	await tool.run("shape.glow", { preset: "Glow: 5 pt; Accent colour 1" });
	await tool.run("shape.shadow", { preset: "No Shadow" });
	const { box } = await boxEffects(tool);
	expect(box.effects).toEqual(["a:glow"]);
});
