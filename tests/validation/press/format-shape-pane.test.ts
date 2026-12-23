import { expect, test } from "vitest";
import type { Random } from "../../harness/seed.ts";
import {
	dialogSettings,
	expectNear,
	find,
	objectNamed,
	openFile,
	random,
	readDocx,
	saveDocx,
	selectObjects,
} from "./support.ts";
import {
	colourName,
	defaultFill,
	draw,
	expectDisabled,
	fillName,
	OVAL,
	openDrawing,
	type Point,
	RECTANGLE,
	savedObject,
	TEXT_BOX,
	textInside,
	withLine,
} from "./support-shapes.ts";

/** A place for a click below the shapes of a seeded drawing. */
function below(values: Random, from = 80, to = 200): Point {
	return [values.int(from, to), values.int(600, 740)];
}

test("press.format-shape-pane.open", async () => {
	const { tool, accent } = await openDrawing(random("press.format-shape-pane.open"), RECTANGLE);
	const expectPane = () => {
		expect(tool.state().taskPane).toBe("Format Shape");
		expect(tool.state().taskPaneSections).toContain("Line");
	};
	await tool.run("format.shape-pane", { section: "line" });
	expectPane();
	await selectObjects(tool, OVAL);
	expectPane();
	expect((await dialogSettings(tool, "shape.fill")).colour).toBe(`Accent ${accent}`);
	await tool.run("select.none");
	expectDisabled(tool, "format.shape-pane");
});

test("press.format-shape-pane.default-shape", async () => {
	const values = random("press.format-shape-pane.default-shape");
	const { tool, accent } = await openDrawing(values, OVAL);
	await tool.run("shape.set-default");
	expect(await draw(tool, "Rectangle", below(values))).toBe("Rectangle 4");
	expect(fillName(tool, "Rectangle 4")).toBe(`Accent ${accent}`);
	expect(fillName(tool, RECTANGLE)).toBe("Accent 1");
});

test("press.format-shape-pane.default-saved", async () => {
	const values = random("press.format-shape-pane.default-saved");
	const { tool, accent } = await openDrawing(values, OVAL);
	await tool.run("shape.set-default");
	const file = await tool.save();
	const definition = find(readDocx(file).theme?.xml, "a:objectDefaults/a:spDef");
	expect(definition, "the theme's a:objectDefaults/a:spDef").toBeDefined();
	expect(colourName(defaultFill(definition))).toBe(`accent${accent}`);
	const opened = await openFile(file);
	const drawn = await draw(opened, "Rectangle", below(values));
	expect(fillName(opened, drawn)).toBe(`Accent ${accent}`);
});

test("press.format-shape-pane.default-text-box", async () => {
	const values = random("press.format-shape-pane.default-text-box");
	const { tool } = await openDrawing(values, TEXT_BOX);
	await tool.run("shape.set-default-text-box");
	const box = await draw(tool, "Text Box", below(values));
	const rectangle = await draw(tool, "Rectangle", below(values, 300, 500));
	expect(objectNamed(tool, box).kind).toBe("text-box");
	expect(fillName(tool, box)).toBe("none");
	expect(textInside(tool, box)).toBe("");
	expect(fillName(tool, rectangle)).toBe("Accent 1");
	const { fill, style } = await savedObject(tool, rectangle);
	expect([fill, colourName(style?.fill?.colour)]).toEqual([null, "accent1"]);
});

/** The width in points of the outline a new document's Rectangle has. */
const STYLE_WIDTH = 1;

test("press.format-shape-pane.default-line", async () => {
	const values = random("press.format-shape-pane.default-line");
	const width = values.pick([1.5, 2.25, 3, 4.5, 6]);
	const { tool } = await withLine(values);
	await tool.run("shape.line", { width });
	await tool.run("shape.set-default");
	const [x, y] = [values.int(80, 200), values.int(400, 480)];
	const line = await draw(tool, "Line", [x, y], [x + values.int(100, 300), y]);
	const rectangle = await draw(tool, "Rectangle", below(values));
	const saved = objectNamed(await saveDocx(tool), line).line;
	expectNear(saved?.width ?? undefined, width, 0.001, "the new line's a:ln w in points");
	const outline = objectNamed(tool, rectangle).line.width;
	expectNear(outline, STYLE_WIDTH, 0.01, "the rectangle's outline");
});
