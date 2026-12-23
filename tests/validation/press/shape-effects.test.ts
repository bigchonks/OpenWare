import { expect, test } from "vitest";
import {
	dialogSettings,
	expectFrame,
	expectNear,
	expectSettings,
	objectNamed,
	openFixture,
	type Press,
	random,
	selectObjects,
	TOLERANCE,
} from "./support.ts";
import {
	ANGLE,
	colourOf,
	EMU,
	EMU_PER_POINT,
	expectAttribute,
	expectScheme,
	inShape,
	isBlack,
	numberIn,
	RECTANGLE,
	SHARE,
	savedObject,
} from "./support-shapes.ts";

// A preset's values are the same whatever the shape, so these tests keep shapes.docx's Rectangle 1;
// the settings typed into the pane are drawn from the run's seed.

const SHADOW = "Offset: Bottom Right";

/** shapes.docx open with Rectangle 1 selected. */
async function withRectangle(): Promise<Press> {
	const tool = await openFixture("shapes.docx");
	await selectObjects(tool, RECTANGLE);
	return tool;
}

/** The effect named, such as a:glow, in Rectangle 1's saved a:effectLst. */
async function savedEffect(tool: Press, name: string) {
	return inShape(await savedObject(tool, RECTANGLE), `a:effectLst/${name}`);
}

test("press.shape-effects.shadow", async () => {
	const tool = await withRectangle();
	await tool.run("shape.shadow", { preset: SHADOW });
	const shadow = await savedEffect(tool, "a:outerShdw");
	expectAttribute(shadow, "blurRad", 50_800, { tolerance: EMU });
	expectAttribute(shadow, "dist", 38_100, { tolerance: EMU });
	expectAttribute(shadow, "dir", 2_700_000, { tolerance: ANGLE });
	const colour = colourOf(shadow);
	expect(isBlack(colour), `the shadow's colour, ${JSON.stringify(colour)}`).toBe(true);
	expectNear(colour?.mods.alpha, 40_000, SHARE, "the shadow's alpha");
	const pane = await dialogSettings(tool, "shape.shadow");
	const shown = { transparency: 60, size: 100, blur: 4, angle: 45, distance: 3 };
	for (const [name, value] of Object.entries(shown))
		expectNear(numberIn(pane, name), value, TOLERANCE.length, name);
});

test("press.shape-effects.shadow-settings", async () => {
	const values = random("press.shape-effects.shadow-settings");
	const accent = values.int(1, 6);
	const angle = values.pick([values.int(1, 44), values.int(46, 359)]);
	const distance = values.int(4, 200);
	const tool = await withRectangle();
	await tool.run("shape.shadow", { preset: SHADOW });
	await tool.run("shape.glow", { preset: "Glow: 5 pt; Accent colour 1" });
	await tool.run("shape.shadow", { colour: `Accent ${accent}`, angle, distance });
	const shadow = await savedEffect(tool, "a:outerShdw");
	expectAttribute(shadow, "dir", angle * 60_000, { tolerance: ANGLE });
	expectAttribute(shadow, "dist", distance * EMU_PER_POINT, { tolerance: EMU });
	expectScheme(shadow, `accent${accent}`);
	expectAttribute(shadow, "blurRad", 50_800, { tolerance: EMU });
	await tool.run("shape.shadow", { preset: "No Shadow" });
	expect((await savedObject(tool, RECTANGLE)).effects).toEqual(["a:glow"]);
});

test("press.shape-effects.reflection", async () => {
	const tool = await withRectangle();
	await tool.run("shape.reflection", { preset: "Half Reflection: Touching" });
	const reflection = await savedEffect(tool, "a:reflection");
	expectAttribute(reflection, "stA", 50_000, { tolerance: SHARE, absent: 100_000 });
	expectAttribute(reflection, "endPos", 55_000, { tolerance: SHARE, absent: 100_000 });
	expectAttribute(reflection, "dist", 0, { tolerance: EMU, absent: 0 });
	expectAttribute(reflection, "blurRad", 6_350, { tolerance: EMU, absent: 0 });
	expectAttribute(reflection, "dir", 5_400_000, { tolerance: ANGLE, absent: 0 });
	expectAttribute(reflection, "sy", -100_000, { tolerance: SHARE, absent: 100_000 });
});

test("press.shape-effects.glow-soft-edges", async () => {
	const values = random("press.shape-effects.glow-soft-edges");
	const [size, accent] = [values.pick([5, 8, 11, 18]), values.int(1, 6)];
	const soft = values.pick([1, 2.5, 5, 10, 25, 50]);
	const tool = await withRectangle();
	const expectGlow = async () => {
		const glow = await savedEffect(tool, "a:glow");
		expectAttribute(glow, "rad", size * EMU_PER_POINT, { tolerance: EMU, absent: 0 });
		expectScheme(glow, `accent${accent}`, { alpha: 40_000 });
	};
	await tool.run("shape.glow", { preset: `Glow: ${size} pt; Accent colour ${accent}` });
	await expectGlow();
	await tool.run("shape.soft-edges", { size: soft });
	const edge = await savedEffect(tool, "a:softEdge");
	expectAttribute(edge, "rad", soft * EMU_PER_POINT, { tolerance: EMU });
	await expectGlow();
	await tool.run("shape.soft-edges", { size: 0 });
	expect(await savedEffect(tool, "a:softEdge"), "a:softEdge").toBeUndefined();
	await expectGlow();
});

test("press.shape-effects.bevel", async () => {
	const tool = await withRectangle();
	await tool.run("shape.bevel", { top: "round", topWidth: 6, topHeight: 6 });
	const bevel = inShape(await savedObject(tool, RECTANGLE), "a:sp3d/a:bevelT");
	expect(bevel, "a:bevelT").toBeDefined();
	expect(bevel?.attributes.prst ?? "circle", "prst, circle when left out").toBe("circle");
	for (const side of ["w", "h"])
		expectAttribute(bevel, side, 76_200, { tolerance: EMU, absent: 76_200 });
	await tool.run("shape.bevel", { top: "none" });
	const flat = await savedObject(tool, RECTANGLE);
	expect(inShape(flat, "a:sp3d/a:bevelT"), "a:bevelT").toBeUndefined();
	expect(flat.wrapping).toBe("in-front");
	const frame = { left: 100, top: 200, width: 150, height: 100 };
	expectFrame(objectNamed(tool, RECTANGLE), frame);
});

test("press.shape-effects.settings", async () => {
	const tool = await withRectangle();
	await expectSettings(tool, "press.shape-effects");
	expect(await dialogSettings(tool, "shape.shadow")).toMatchObject({
		...{ size: 100, transparency: 0, blur: 0, angle: 0, distance: 0 },
	});
	expect(await dialogSettings(tool, "shape.bevel")).toMatchObject({
		...{ top: "none", topWidth: 0, topHeight: 0 },
		...{ bottom: "none", bottomWidth: 0, bottomHeight: 0 },
	});
});
