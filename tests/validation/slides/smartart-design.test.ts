import { expect, test } from "vitest";
import { numbers, random, savePptx } from "./support.ts";
import {
	blankWithSmartArt,
	diagramParts,
	expectPlaces,
	expectRow,
	lineShapes,
	smartartOf,
	uniqueId,
	words,
} from "./support-tables.ts";

const OFFICE_ART = "urn:microsoft.com/office/officeart/2005/8";

test("slides.smartart-design.layout", async () => {
	const texts = words(random("slides.smartart-design.layout"), 5);
	const tool = await blankWithSmartArt("Basic Block List", texts);
	await tool.run("smartart.layout", { layout: "Basic Process" });
	const graphic = smartartOf(tool);
	expect(graphic.layout).toBe("Basic Process");
	expect(graphic.lines).toEqual(texts.map((text) => ({ text, level: 1 })));
	expectRow(graphic, texts, "right");
	const pptx = await savePptx(tool);
	expect(uniqueId(pptx, diagramParts(pptx).layout)).toBe(`${OFFICE_ART}/layout/process1`);
});

test("slides.smartart-design.colours", async () => {
	const tool = await blankWithSmartArt("Basic Block List");
	const first = await savePptx(tool);
	expect(uniqueId(first, diagramParts(first).colours)).toBe(`${OFFICE_ART}/colors/accent1_2`);
	await tool.run("smartart.colours", { colours: "Colourful - Accent Colours" });
	const second = await savePptx(tool);
	expect(uniqueId(second, diagramParts(second).colours)).toBe(`${OFFICE_ART}/colors/colorful1`);
	const accents = lineShapes(smartartOf(tool)).map((shape) => shape.fill.colour?.theme ?? "");
	expect(accents.every((theme) => theme.startsWith("Accent"))).toBe(true);
	expect(new Set(accents.map((theme) => theme.slice(0, 8))).size).toBeGreaterThan(1);
});

test("slides.smartart-design.style", async () => {
	const tool = await blankWithSmartArt("Basic Block List");
	const first = await savePptx(tool);
	expect(uniqueId(first, diagramParts(first).quickStyle)).toBe(`${OFFICE_ART}/quickstyle/simple1`);
	await tool.run("smartart.style", { style: "Intense Effect" });
	const second = await savePptx(tool);
	expect(uniqueId(second, diagramParts(second).quickStyle)).toBe(
		`${OFFICE_ART}/quickstyle/simple5`,
	);
});

test("slides.smartart-design.rtl", async () => {
	const texts = words(random("slides.smartart-design.rtl"), 3);
	const tool = await blankWithSmartArt("Basic Process", texts);
	const before = smartartOf(tool).shapes;
	await tool.run("smartart.right-to-left", { on: true });
	const reversed = smartartOf(tool);
	expect(reversed.rightToLeft).toBe(true);
	expectRow(reversed, texts, "left");
	await tool.run("smartart.right-to-left", { on: false });
	const back = smartartOf(tool);
	expect(back.rightToLeft).toBe(false);
	expectPlaces(back.shapes, before);
});

test("slides.smartart-design.reset", async () => {
	const values = random("slides.smartart-design.reset");
	const texts = words(values, 3);
	const chosen = values.int(1, 3);
	const hex = numbers(1, 6)
		.map(() => values.pick([..."0123456789ABCDEF"]))
		.join("");
	const tool = await blankWithSmartArt("Basic Process", texts);
	await tool.run("smartart.select-shape", { line: chosen });
	await tool.run("shape.fill", { colour: `#${hex}` });
	const before = smartartOf(tool);
	expect(lineShapes(before)[chosen - 1]?.fill.colour?.hex).toBe(`#${hex}`);
	await tool.run("object.select", { objects: ["Diagram 1"] });
	await tool.run("smartart.reset-graphic");
	const after = smartartOf(tool);
	const fills = lineShapes(after).map((shape) => shape.fill);
	expect(fills).toEqual(Array(3).fill(fills[chosen === 1 ? 1 : 0]));
	expect([after.layout, after.lines]).toEqual([before.layout, before.lines]);
	expectPlaces(after.shapes, before.shapes);
});
