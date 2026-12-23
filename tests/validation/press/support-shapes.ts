import { expect } from "vitest";
import type { HeadlessFile } from "../../../packages/tool-sdk/src/headless/index.ts";
import {
	adjustmentIn,
	customPathsIn,
	type Frame,
	type Point,
	type Subpath,
} from "../../harness/office/geometry.ts";
import type { Random } from "../../harness/seed.ts";
import {
	allObjects,
	type Docx,
	type DocxObject,
	type DocxRun,
	descendants,
	expectFrame,
	find,
	makeShapes,
	newDocument,
	objectNamed,
	openFile,
	type Press,
	paragraphsIn,
	saveDocx,
	selectObjects,
	shapes,
	textOf,
	word,
	writeDocx,
	type XmlElement,
} from "./support.ts";

// What the tests of shapes, text boxes, lines, fills, outlines, effects and WordArt share: seeded
// drawings, drawing and dragging on a page, and readings of a saved shape that support.ts does not
// summarise. What Slides' tests read the same way is in tests/harness/office/.

export {
	bottomPoint,
	boundsOf,
	centre,
	corners,
	expectPoint,
	expectSamePoints,
	type Frame,
	leftPoint,
	type Point,
	rightPoint,
	topPoint,
} from "../../harness/office/geometry.ts";
export {
	byLocalName,
	colourAt,
	colourOf,
	defaultFill,
	expectAttribute,
	expectScheme,
	gradientStops,
	isBlack,
	lightness,
	numberIn,
	pngSize,
	randomHex,
} from "../../harness/office/look.ts";
export { EMU_PER_POINT } from "../../harness/office/package.ts";

/** Saved lengths within 0.1 pt, angles within 0.1 degree and percentages within 0.1 %, in the units files hold them in. */
export const EMU = 1_270;
export const ANGLE = 6_000;
export const SHARE = 100;

// Seeded drawings

export const RECTANGLE = "Rectangle 1";
export const OVAL = "Oval 2";
export const TEXT_BOX = "Text Box 3";

/** A document like shapes.docx: Rectangle 1 filled Accent 1, Oval 2 to its right and Text Box 3 below both, holding one word. */
export interface Drawing {
	readonly file: HeadlessFile;
	readonly rectangle: Frame;
	readonly oval: Frame;
	readonly box: Frame;
	/** The word Text Box 3 holds. */
	readonly note: string;
	/** Oval 2's fill: the number of an accent colour, never 1. */
	readonly accent: number;
}

/** shapes.docx with other words, places, sizes and an accent of its own for Oval 2. The shapes end above 590 pt. */
export function makeDrawing(values: Random): Drawing {
	const made = makeShapes(values);
	const accent = values.int(2, 6);
	const objects = made.objects.map((object) =>
		object.name === OVAL ? { ...object, fill: `accent${accent}` } : object,
	);
	const [rectangle, oval, box] = objects.map(
		({ left = 0, top = 0, width, height }): Frame => ({ left, top, width, height }),
	);
	if (rectangle === undefined || oval === undefined || box === undefined)
		throw new Error("makeShapes makes three objects");
	const bytes = writeDocx(shapes(made.paragraph(1).text, objects));
	return {
		file: { name: made.file.name, bytes },
		...{ rectangle, oval, box, accent, note: made.note },
	};
}

/** A seeded drawing open with the objects named selected, or with the cursor in the text without names. */
export async function openDrawing(
	values: Random,
	...selected: string[]
): Promise<Drawing & { readonly tool: Press }> {
	const drawing = makeDrawing(values);
	const tool = await openFile(drawing.file);
	if (selected.length > 0) await selectObjects(tool, ...selected);
	return { ...drawing, tool };
}

/** A frame of whole points well inside an A4 page. */
export function pageFrame(values: Random): Frame {
	return {
		left: values.int(80, 250),
		top: values.int(120, 350),
		width: values.int(80, 250),
		height: values.int(60, 250),
	};
}

/** `count` made-up words with a capital, none twice. */
export function words(values: Random, count: number): string[] {
	const made: string[] = [];
	while (made.length < count) made.push(word(values, made));
	return made;
}

// Drawing

function everyName(tool: Press): string[] {
	const names = (objects: ReturnType<Press["state"]>["objects"]): string[] =>
		objects.flatMap((object) => [object.name, ...names(object.children)]);
	return names(tool.state().objects);
}

/** Runs `action`, which makes one object, and returns the new object's name. */
export async function nameOfNew(tool: Press, action: () => Promise<unknown>): Promise<string> {
	const before = everyName(tool);
	await action();
	const added = everyName(tool).filter((name) => !before.includes(name));
	expect(added, "the new objects").toHaveLength(1);
	return added[0] ?? "";
}

/** Runs shape.draw on page 1 with its arguments and returns the new object's name. */
export function drawWith(tool: Press, args: Readonly<Record<string, unknown>>): Promise<string> {
	return nameOfNew(tool, () => tool.run("shape.draw", { page: 1, ...args }));
}

/** Draws a shape on page 1 as a drag from `from` to `to`, or a click at `from`, and returns its name. */
export function draw(tool: Press, shape: string, from: Point, to?: Point): Promise<string> {
	const drag = to === undefined ? {} : { toX: to[0], toY: to[1] };
	return drawWith(tool, { shape, x: from[0], y: from[1], ...drag });
}

/** Draws a shape on page 1 as a drag from its frame's top-left to its bottom-right corner, and returns its name. */
export function drawFrame(tool: Press, shape: string, frame: Frame): Promise<string> {
	const { left, top, width, height } = frame;
	return draw(tool, shape, [left, top], [left + width, top + height]);
}

/** Drags whatever is at `from` on page 1 to `to` with Alt held, so nothing snaps. */
export async function dragTo(tool: Press, from: Point, to: Point): Promise<void> {
	const [x, y] = from;
	await tool.run("object.drag", { page: 1, x, y, toX: to[0], toY: to[1], alt: true });
}

/** A new document with one shape drawn over a seeded frame, and selected. */
export async function withDrawn(values: Random, shape: string) {
	const frame = pageFrame(values);
	const tool = await newDocument();
	const name = await drawFrame(tool, shape, frame);
	await selectObjects(tool, name);
	return { tool, frame, name };
}

/** A new document with a line drawn across the page and selected. */
export async function withLine(values: Random) {
	const from: Point = [values.int(80, 200), values.int(120, 300)];
	const to: Point = [from[0] + values.int(100, 300), from[1]];
	const tool = await newDocument();
	const name = await draw(tool, "Line", from, to);
	await selectObjects(tool, name);
	return { tool, name, from, to };
}

// The state

/** The text an object holds, its paragraphs joined by "\n"; empty for one that holds none. */
export function textInside(tool: Press, name: string): string {
	const holds = tool.state().texts.some((text) => "object" in text.in && text.in.object === name);
	return holds ? paragraphsIn(tool, { object: name }).map(textOf).join("\n") : "";
}

/** The theme colour an object's fill follows, such as Accent 1, or its kind when it is not solid. */
export function fillName(tool: Press, name: string): string | null | undefined {
	const { fill } = objectNamed(tool, name);
	return fill.kind === "solid" ? fill.colour?.theme : fill.kind;
}

/** Expects the commands named to be in state().disabled. */
export function expectDisabled(tool: Press, ...commands: string[]): void {
	expect(tool.state().disabled).toEqual(expect.arrayContaining(commands));
}

// A saved shape

/** Saves as File > Save does, and reads the object named in the saved file. */
export async function savedObject(tool: Press, name: string): Promise<DocxObject> {
	return objectNamed(await saveDocx(tool), name);
}

/** The names of a saved file's objects, those in groups and canvases included. */
export function savedNames(docx: Docx): string[] {
	return allObjects(docx.objects).map((object) => object.name);
}

/** The element down `path` in a saved shape's wps:spPr, such as a:effectLst/a:glow. */
export function inShape(object: DocxObject, path: string): XmlElement | undefined {
	return find(object.graphic, `wps:spPr/${path}`);
}

/** The element down `path` in a saved shape's wps:bodyPr, such as a:spAutoFit. */
export function inBody(object: DocxObject, path: string): XmlElement | undefined {
	return find(object.graphic, `wps:bodyPr/${path}`);
}

/** Where the outline of a saved custom shape runs on the page, whose frame the state gives. */
export async function savedPaths(tool: Press, name: string): Promise<Subpath[]> {
	const saved = await savedObject(tool, name);
	expect(saved.geometry, `${name}'s geometry`).toBe("custom");
	const { left, top, width, height } = objectNamed(tool, name);
	expectFrame(saved, { width, height });
	return customPathsIn(find(saved.graphic, "wps:spPr"), { left, top, width, height });
}

/** The value of a saved preset's adjustment, such as adj, or undefined when it has none. */
export function adjustment(object: DocxObject, name: string): number | undefined {
	return adjustmentIn(find(object.graphic, "wps:spPr"), name);
}

/** The object a saved connector's end is glued to by its a:stCxn or a:endCxn, or null for a loose end. */
export function gluedTo(docx: Docx, connector: string, end: "a:stCxn" | "a:endCxn"): string | null {
	const glue = find(objectNamed(docx, connector).graphic, `wps:cNvCnPr/${end}`);
	if (glue === undefined) return null;
	const { id } = glue.attributes;
	const target = allObjects(docx.objects).find((object) =>
		[String(object.id), find(object.graphic, "wps:cNvPr")?.attributes.id].includes(id),
	);
	return target?.name ?? `no object with the id ${id}`;
}

const SAME: Record<string, string> = { dk1: "tx1", lt1: "bg1", dk2: "tx2", lt2: "bg2" };

/** A saved colour as a theme colour's name, the text and background ones as tx1 to bg2 whichever way the file names them, or #RRGGBB. */
export function colourName(
	colour: { readonly kind: string; readonly value: string } | null | undefined,
): string {
	if (colour === null || colour === undefined) return "no colour";
	if (colour.kind === "scheme") return SAME[colour.value] ?? colour.value;
	return colour.kind === "rgb" ? `#${colour.value}` : colour.value;
}

/** The runs with text of a saved object, all its paragraphs together. */
export function savedRuns(docx: Docx, name: string): DocxRun[] {
	const runs = paragraphsIn(docx, { object: name }).flatMap((paragraph) => paragraph.runs);
	expect(runs.length, `runs in ${name}`).toBeGreaterThan(0);
	return runs;
}

/** What a saved run sets itself, such as w14:textFill, or undefined. */
export function ownLook(run: DocxRun, name: string): XmlElement | undefined {
	return find(run.xml, `w:rPr/${name}`);
}

/** The first colour in a w14 element, such as w14:textFill, as colourName gives it. */
export function textColour(element: XmlElement | undefined): string {
	const [scheme] = descendants(element, "w14:schemeClr");
	if (scheme !== undefined)
		return colourName({ kind: "scheme", value: scheme.attributes["w14:val"] ?? "" });
	const [rgb] = descendants(element, "w14:srgbClr");
	const value = rgb?.attributes["w14:val"];
	return value === undefined ? "no colour" : `#${value.toUpperCase()}`;
}
