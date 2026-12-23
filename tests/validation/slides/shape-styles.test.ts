import { expect, test } from "vitest";
import { makeDeck, objectNamed, openFile, random, selectObjects, shapeNamed } from "./support.ts";
import { randomHex, savedShape, savedSlide } from "./support-shapes.ts";

/** A seeded deck shaped like deck.pptx, open with its first shape, the box, selected on slide 3. */
async function withBox(id: string) {
	const values = random(id);
	const deck = makeDeck(values);
	const [box, circle] = deck.shapes;
	if (box === undefined || circle === undefined) throw new Error("The deck has two shapes");
	const tool = await openFile(deck.file);
	await selectObjects(tool, 3, box.name);
	return { values, tool, box: box.name, circle: circle.name };
}

test("slides.shape-styles.outline", async () => {
	const { values, tool, box } = await withBox("slides.shape-styles.outline");
	const accent = values.int(2, 6);
	await tool.run("shape.style", { style: `Coloured Outline - Accent ${accent}` });
	const styled = objectNamed(tool, box, 3);
	expect(styled.fill.colour?.theme).toBe("Background 1");
	expect(styled.line.colour?.theme).toBe(`Accent ${accent}`);
	expect(styled.text?.paragraphs[0]?.runs[0]?.colour.theme).toBe("Text 1");
	const saved = await savedShape(tool, 3, box);
	expect([saved.style?.fill?.index, saved.style?.fill?.colour?.value]).toEqual(["1", "lt1"]);
	expect([saved.style?.line?.index, saved.style?.line?.colour?.value]).toEqual([
		"2",
		`accent${accent}`,
	]);
	expect([saved.style?.font?.index, saved.style?.font?.colour?.value]).toEqual(["minor", "dk1"]);
	expect(saved.fill).toBeNull();
	expect(saved.line).toBeNull();
});

test("slides.shape-styles.clears-own", async () => {
	const { values, tool, box } = await withBox("slides.shape-styles.clears-own");
	const accent = values.int(2, 6);
	await tool.run("shape.fill", { colour: randomHex(values) });
	await tool.run("shape.style", { style: `Coloured Fill - Accent ${accent}` });
	expect(objectNamed(tool, box, 3).fill.colour?.theme).toBe(`Accent ${accent}`);
	const saved = await savedShape(tool, 3, box);
	expect(saved.fill).toBeNull();
	expect([saved.style?.fill?.index, saved.style?.fill?.colour?.value]).toEqual([
		"1",
		`accent${accent}`,
	]);
});

test("slides.shape-styles.intense", async () => {
	const { values, tool, box } = await withBox("slides.shape-styles.intense");
	const accent = values.int(1, 6);
	await tool.run("shape.style", { style: `Intense Effect - Accent ${accent}` });
	const { style } = await savedShape(tool, 3, box);
	expect([style?.fill?.index, style?.fill?.colour?.value]).toEqual(["3", `accent${accent}`]);
	expect([style?.effect?.index, style?.effect?.colour?.value]).toEqual(["3", `accent${accent}`]);
});

test("slides.shape-styles.several", async () => {
	const { values, tool, box, circle } = await withBox("slides.shape-styles.several");
	const accent = values.int(1, 6);
	const title = objectNamed(tool, "Title 1", 3);
	await tool.run("object.select", { objects: [circle], mode: "toggle" });
	await tool.run("shape.style", { style: `Coloured Fill - Accent ${accent}` });
	for (const name of [box, circle]) {
		expect(objectNamed(tool, name, 3).fill.colour?.theme, name).toBe(`Accent ${accent}`);
	}
	expect(objectNamed(tool, "Title 1", 3)).toEqual(title);
	const { slide } = await savedSlide(tool, 3);
	for (const name of [box, circle]) {
		const saved = shapeNamed(slide, name);
		expect(saved.style?.fill?.colour?.value, name).toBe(`accent${accent}`);
		expect(saved.fill, name).toBeNull();
	}
});

test("slides.shape-styles.disabled", async () => {
	const deck = makeDeck(random("slides.shape-styles.disabled"));
	const box = deck.shapes[0]?.name ?? "";
	const tool = await openFile(deck.file);
	await tool.run("slide.select", { slide: 3 });
	expect(tool.state().disabled).toContain("shape.style");
	await tool.run("shape.style", { style: "Coloured Fill - Accent 2" }).catch(() => undefined);
	expect(objectNamed(tool, box, 3).fill.colour?.theme).toBe("Accent 1");
});
