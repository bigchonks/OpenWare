import { expect, test } from "vitest";
import { objectNamed, paragraphAt, problemAfter, random, saveDocx, word } from "./support.ts";
import {
	colourName,
	expectDisabled,
	fillName,
	OVAL,
	openDrawing,
	RECTANGLE,
	randomHex,
	savedObject,
	TEXT_BOX,
} from "./support-shapes.ts";

test("press.shape-styles.outline", async () => {
	const values = random("press.shape-styles.outline");
	const accent = values.int(1, 6);
	const { tool } = await openDrawing(values, RECTANGLE);
	await tool.run("shape.style", { style: `Coloured Outline - Accent ${accent}` });
	expect(fillName(tool, RECTANGLE)).toBe("Background 1");
	expect(objectNamed(tool, RECTANGLE).line.colour?.theme).toBe(`Accent ${accent}`);
	const { style, fill, line } = await savedObject(tool, RECTANGLE);
	expect([style?.fill?.index, colourName(style?.fill?.colour)]).toEqual(["1", "bg1"]);
	expect([style?.line?.index, colourName(style?.line?.colour)]).toEqual(["2", `accent${accent}`]);
	expect([style?.font?.index, colourName(style?.font?.colour)]).toEqual(["minor", "tx1"]);
	expect([fill, line], "its own fill and line").toEqual([null, null]);
});

test("press.shape-styles.clears-own", async () => {
	const values = random("press.shape-styles.clears-own");
	const accent = values.int(1, 6);
	const { tool } = await openDrawing(values, RECTANGLE);
	await tool.run("shape.fill", { colour: randomHex(values) });
	await tool.run("shape.style", { style: `Coloured Fill - Accent ${accent}` });
	expect(fillName(tool, RECTANGLE)).toBe(`Accent ${accent}`);
	const { style, fill } = await savedObject(tool, RECTANGLE);
	expect(fill).toBeNull();
	expect([style?.fill?.index, colourName(style?.fill?.colour)]).toEqual(["1", `accent${accent}`]);
});

test("press.shape-styles.intense", async () => {
	const values = random("press.shape-styles.intense");
	const accent = values.int(1, 6);
	const { tool } = await openDrawing(values, RECTANGLE);
	await tool.run("shape.style", { style: `Intense Effect - Accent ${accent}` });
	const { style } = await savedObject(tool, RECTANGLE);
	expect([style?.fill?.index, colourName(style?.fill?.colour)]).toEqual(["3", `accent${accent}`]);
	expect([style?.effect?.index, colourName(style?.effect?.colour)]).toEqual([
		"3",
		`accent${accent}`,
	]);
	expect(style?.line?.index).toBe("0");
});

test("press.shape-styles.several", async () => {
	const values = random("press.shape-styles.several");
	const { tool, accent: other, note } = await openDrawing(values, RECTANGLE, TEXT_BOX);
	const accent = values.int(2, 6);
	await tool.run("shape.style", { style: `Coloured Fill - Accent ${accent}` });
	const docx = await saveDocx(tool);
	for (const name of [RECTANGLE, TEXT_BOX]) {
		expect(fillName(tool, name), name).toBe(`Accent ${accent}`);
		const { style, fill } = objectNamed(docx, name);
		expect(colourName(style?.fill?.colour), name).toBe(`accent${accent}`);
		expect(fill, name).toBeNull();
	}
	const { runs } = paragraphAt(tool, 1, { object: TEXT_BOX });
	expect(runs.map((run) => run.text).join("")).toBe(note);
	for (const run of runs) expect(run.colour.theme, "the text's colour").toBe("Background 1");
	expect(fillName(tool, OVAL)).toBe(`Accent ${other}`);
});

test("press.shape-styles.problems", async () => {
	const values = random("press.shape-styles.problems");
	const { tool } = await openDrawing(values, RECTANGLE);
	const style = `${word(values)} - Accent ${values.int(1, 6)}`;
	expect(await problemAfter(tool, () => tool.run("shape.style", { style }))).toBe(
		`There is no shape style named ${style}.`,
	);
	await tool.run("select.none");
	expectDisabled(tool, "shape.style");
	await tool
		.run("shape.style", { style: `Coloured Fill - Accent ${values.int(2, 6)}` })
		.catch(() => undefined);
	expect(fillName(tool, RECTANGLE)).toBe("Accent 1");
});
