import { expect, test } from "vitest";
import { makeDeck, objectNamed, openFile, random, selectObjects } from "./support.ts";
import { boxAndCircle, centre, randomHex, savedShape } from "./support-shapes.ts";

/** A seeded deck shaped like deck.pptx, open with its first shape, the box, selected on slide 3. */
async function withBox(id: string) {
	const values = random(id);
	const deck = makeDeck(values);
	const box = deck.shapes[0]?.name ?? "";
	const tool = await openFile(deck.file);
	await selectObjects(tool, 3, box);
	return { values, tool, box };
}

const LIGHTER = [
	["Lighter 80%", 20_000, 80_000],
	["Lighter 60%", 40_000, 60_000],
	["Lighter 40%", 60_000, 40_000],
] as const;

test("slides.fill.theme", async () => {
	const { values, tool, box } = await withBox("slides.fill.theme");
	const accent = values.int(1, 6);
	const [variant, lumMod, lumOff] = values.pick(LIGHTER);
	const outline = objectNamed(tool, box, 3).line;
	await tool.run("shape.fill", { colour: `Accent ${accent}, ${variant}` });
	const { fill } = await savedShape(tool, 3, box);
	expect(fill?.kind).toBe("solid");
	expect([fill?.colour?.kind, fill?.colour?.value]).toEqual(["scheme", `accent${accent}`]);
	expect([fill?.colour?.mods.lumMod, fill?.colour?.mods.lumOff]).toEqual([lumMod, lumOff]);
	expect(objectNamed(tool, box, 3).line).toEqual(outline);
});

test("slides.fill.more-colours", async () => {
	const { values, tool, box } = await withBox("slides.fill.more-colours");
	const hex = randomHex(values);
	const transparency = values.int(5, 95);
	await tool.run("shape.fill", { colour: hex, transparency });
	const { fill } = await savedShape(tool, 3, box);
	expect(fill?.kind).toBe("solid");
	expect([fill?.colour?.kind, fill?.colour?.value]).toEqual(["rgb", hex.slice(1)]);
	expect(fill?.colour?.mods.alpha).toBe((100 - transparency) * 1000);
	expect(tool.state().recentColours[0]).toBe(hex);
});

test("slides.fill.eyedropper", async () => {
	const values = random("slides.fill.eyedropper");
	const hex = randomHex(values);
	const { file, box, circle } = boxAndCircle(values, { circleFill: hex });
	const tool = await openFile(file);
	await selectObjects(tool, 3, box.name);
	const [x, y] = centre(circle);
	await tool.run("shape.fill-eyedropper", { x, y });
	const { fill } = await savedShape(tool, 3, box.name);
	expect(fill?.kind).toBe("solid");
	expect([fill?.colour?.kind, fill?.colour?.value]).toEqual(["rgb", hex.slice(1)]);
});

test("slides.fill.none-background", async () => {
	const { tool, box } = await withBox("slides.fill.none-background");
	const outline = objectNamed(tool, box, 3).line;
	await tool.run("shape.no-fill");
	expect((await savedShape(tool, 3, box)).fill?.kind).toBe("none");
	expect(objectNamed(tool, box, 3).line).toEqual(outline);
	await tool.run("shape.fill-background");
	const saved = await savedShape(tool, 3, box);
	expect(["1", "true"]).toContain(saved.xml.attributes.useBgFill);
	expect(saved.fill).toBeNull();
});

test("slides.fill.targets", async () => {
	const values = random("slides.fill.targets");
	const deck = makeDeck(values);
	const accent = values.int(1, 6);
	const tool = await openFile(deck.file);
	await tool.run("slide.select", { slide: 3 });
	expect(tool.state().disabled).toContain("shape.fill");
	const fills = () => deck.shapes.map((shape) => objectNamed(tool, shape.name, 3).fill);
	const before = fills();
	await tool.run("object.select", { objects: ["Title 1"] });
	await tool.run("shape.fill", { colour: `Accent ${accent}` });
	const title = objectNamed(tool, "Title 1", 3).fill;
	expect([title.kind, title.colour?.theme]).toEqual(["solid", `Accent ${accent}`]);
	expect(fills()).toEqual(before);
});
