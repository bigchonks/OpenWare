import { expect, test } from "vitest";
import {
	dialogSettings,
	expectFrame,
	expectNear,
	expectSettings,
	objectNamed,
	openFixture,
	problemAfter,
	random,
	saveDocx,
	selectObjects,
} from "./support.ts";
import {
	expectDisabled,
	fillName,
	OVAL,
	openDrawing,
	RECTANGLE,
	randomHex,
	SHARE,
	savedObject,
	TEXT_BOX,
	textInside,
} from "./support-shapes.ts";

const LIGHTER = [
	["Lighter 80%", 20_000, 80_000],
	["Lighter 60%", 40_000, 60_000],
	["Lighter 40%", 60_000, 40_000],
] as const;

test("press.fill.theme", async () => {
	const values = random("press.fill.theme");
	const accent = values.int(1, 6);
	const [variant, lumMod, lumOff] = values.pick(LIGHTER);
	const { tool } = await openDrawing(values, RECTANGLE);
	const { fill: _, ...before } = objectNamed(tool, RECTANGLE);
	await tool.run("shape.fill", { colour: `Accent ${accent}, ${variant}` });
	const { fill } = await savedObject(tool, RECTANGLE);
	expect(fill?.kind).toBe("solid");
	expect([fill?.colour?.kind, fill?.colour?.value]).toEqual(["scheme", `accent${accent}`]);
	expectNear(fill?.colour?.mods.lumMod, lumMod, SHARE, "lumMod");
	expectNear(fill?.colour?.mods.lumOff, lumOff, SHARE, "lumOff");
	const after = objectNamed(tool, RECTANGLE);
	expectFrame(after, before);
	expect([after.line, after.wrapping]).toEqual([before.line, before.wrapping]);
});

test("press.fill.more-colours", async () => {
	const values = random("press.fill.more-colours");
	const [hex, other] = [randomHex(values), randomHex(values)];
	const [transparency, past] = [values.int(5, 95), values.int(101, 200)];
	const { tool } = await openDrawing(values, RECTANGLE);
	await tool.run("shape.fill", { colour: hex, transparency });
	const problem = await problemAfter(tool, () =>
		tool.run("shape.fill", { colour: other, transparency: past }),
	);
	expect(problem).toBe("The transparency must be between 0 and 100 %.");
	const { fill } = await savedObject(tool, RECTANGLE);
	expect(fill?.kind).toBe("solid");
	expect([fill?.colour?.kind, fill?.colour?.value]).toEqual(["rgb", hex.slice(1)]);
	expectNear(fill?.colour?.mods.alpha, (100 - transparency) * 1000, SHARE, "alpha");
});

test("press.fill.none", async () => {
	const { tool, rectangle, oval } = await openDrawing(random("press.fill.none"), RECTANGLE, OVAL);
	const lines = () => [RECTANGLE, OVAL].map((name) => objectNamed(tool, name).line);
	const before = lines();
	await tool.run("shape.no-fill");
	expect(lines()).toEqual(before);
	const docx = await saveDocx(tool);
	for (const [name, frame] of [[RECTANGLE, rectangle] as const, [OVAL, oval] as const]) {
		expect(objectNamed(docx, name).fill?.kind, name).toBe("none");
		expectFrame(objectNamed(tool, name), frame);
	}
});

test("press.fill.targets", async () => {
	const values = random("press.fill.targets");
	const chosen = values.int(1, 6);
	const { tool, accent, note } = await openDrawing(values);
	expectDisabled(tool, "shape.fill", "shape.no-fill");
	await selectObjects(tool, TEXT_BOX);
	await tool.run("shape.fill", { colour: `Accent ${chosen}` });
	expect(fillName(tool, TEXT_BOX)).toBe(`Accent ${chosen}`);
	expect(textInside(tool, TEXT_BOX)).toBe(note);
	expect([RECTANGLE, OVAL].map((name) => fillName(tool, name))).toEqual([
		"Accent 1",
		`Accent ${accent}`,
	]);
});

test("press.fill.settings", async () => {
	const tool = await openFixture("shapes.docx");
	await selectObjects(tool, RECTANGLE);
	await expectSettings(tool, "press.fill");
	const section = await dialogSettings(tool, "shape.fill");
	expect(section).toMatchObject({ colour: "Accent 1", transparency: 0 });
});
