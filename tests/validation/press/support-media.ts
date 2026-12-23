import { expect } from "vitest";
import type {
	HeadlessFile,
	PressChart,
	PressEquation,
	PressPicture,
	PressSmartArt,
	PressSmartArtShape,
} from "../../../packages/tool-sdk/src/headless/index.ts";
import { lineShapes } from "../../harness/office/diagram.ts";
import type { Relationship } from "../../harness/office/package.ts";
import { decodePng, type ImageInfo, imageInfo } from "../../harness/office/pictures.ts";
import type { Random } from "../../harness/seed.ts";
import {
	type Docx,
	type DocxObject,
	descendants,
	expectFrame,
	find,
	newDocument,
	objectNamed,
	openFile,
	type Press,
	png,
	saveDocx,
	selectObjects,
	word,
	writeDocx,
	type XmlElement,
} from "./support.ts";

// What the tests of pictures, charts, SmartArt and equations share: pictures and documents made for
// the run, the state's pictures, charts, graphics and equations by name, and what a saved document
// holds of them.

/** Points per pixel at 96 dpi, the resolution of the pictures made here. */
export const POINTS_PER_PIXEL = 0.75;

/** An object in line with text, as offsets count it. */
export const OBJECT = "\uFFFC";

/** The size of a new chart or SmartArt graphic. */
export const GRAPHIC = { width: 432, height: 252 } as const;

/** Made-up words, `count` of them, unlike each other and `taken`. */
export function words(values: Random, count: number, taken: readonly string[] = []): string[] {
	const made: string[] = [];
	for (let i = 0; i < count; i++) made.push(word(values, [...taken, ...made]));
	return made;
}

// Pictures made for the run

/** A PNG picture made as photo.png is: its left half one colour and its right half another. */
export interface MadePicture {
	readonly file: HeadlessFile;
	/** Its size in pixels, multiples of 4. */
	readonly width: number;
	readonly height: number;
	/** The colours of its halves, #RRGGBB, far from each other. */
	readonly left: string;
	readonly right: string;
	/** Its size in line with text, whole points, narrower than an A4 page's text. */
	readonly frame: { readonly width: number; readonly height: number };
}

const hex = (channels: readonly number[]) =>
	`#${channels.map((channel) => channel.toString(16).padStart(2, "0").toUpperCase()).join("")}`;

/** A light colour and a dark one, in either order. */
function twoColours(values: Random): [string, string] {
	const light = hex([0, 1, 2].map(() => values.int(200, 255)));
	const dark = hex([0, 1, 2].map(() => values.int(0, 80)));
	return values.pick([
		[light, dark],
		[dark, light],
	]);
}

/** A landscape picture 240 to 560 px wide, at 96 dpi, named after a made-up word. */
export function makePicture(values: Random): MadePicture {
	const width = values.int(60, 140) * 4;
	const height = values.int(30, Math.floor(width / 1.2 / 4)) * 4;
	const [left, right] = twoColours(values);
	const bytes = png(width, height, (x) => (x < width / 2 ? left : right));
	const frame = { width: width * POINTS_PER_PIXEL, height: height * POINTS_PER_PIXEL };
	const file = { name: `${word(values).toLowerCase()}.png`, bytes };
	return { file, width, height, left, right, frame };
}

/** An SVG picture made as logo.svg is: one rectangle filling it, 80 to 400 by 40 to 200 px. */
export function makeSvg(values: Random): Omit<MadePicture, "left" | "right"> {
	const [width, height] = [values.int(20, 100) * 4, values.int(10, 50) * 4];
	const [fill] = twoColours(values);
	const text = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="${width}" height="${height}" fill="${fill}"/></svg>\n`;
	const file = {
		name: `${word(values).toLowerCase()}.svg`,
		bytes: new TextEncoder().encode(text),
	};
	const frame = { width: width * POINTS_PER_PIXEL, height: height * POINTS_PER_PIXEL };
	return { file, width, height, frame };
}

/** A picture made as subject.png is: a light background with a dark square in its middle. */
export interface MadeSubject {
	readonly file: HeadlessFile;
	/** Its width and height in pixels. */
	readonly size: number;
	readonly background: string;
	readonly subject: string;
	/** A pixel's place across and down in the background, and one in the square. */
	readonly outside: number;
	readonly inside: number;
}

export function makeSubject(values: Random): MadeSubject {
	const size = values.int(40, 70) * 4;
	const [from, to] = [size / 4, (size * 3) / 4];
	const background = hex([0, 1, 2].map(() => values.int(220, 255)));
	const subject = hex([0, 1, 2].map(() => values.int(0, 80)));
	const within = (at: number) => at >= from && at < to;
	const bytes = png(size, size, (x, y) => (within(x) && within(y) ? subject : background));
	const file = { name: `${word(values).toLowerCase()}.png`, bytes };
	return { file, size, background, subject, outside: 10, inside: size / 2 };
}

/** A document made as picture.docx is, three paragraphs with a made picture alone in the second, open with Picture 1 selected. */
export async function openPicture(
	values: Random,
): Promise<{ tool: Press; picture: MadePicture; texts: readonly string[] }> {
	const picture = makePicture(values);
	const [above = "", below = "", name = ""] = words(values, 3);
	const object = { name: "Picture 1", ...picture.frame, picture: picture.file };
	const bytes = writeDocx({ blocks: [`${above}.`, { text: [{ object }] }, `${below}.`] });
	const tool = await openFile({ name: `${name.toLowerCase()}.docx`, bytes });
	await selectObjects(tool, "Picture 1");
	return { tool, picture, texts: [`${above}.`, OBJECT, `${below}.`] };
}

/** A new document with `files` inserted by Insert > Pictures, each in a call of its own, the last one selected. */
export async function newWithPictures(...files: HeadlessFile[]): Promise<Press> {
	const tool = await newDocument();
	for (const file of files) await tool.run("insert.pictures", { files: [file] });
	return tool;
}

// The state

function held<Part>(part: Part | null, name: string, what: string): Part {
	if (part === null || part === undefined) throw new Error(`${name} is no ${what}`);
	return part;
}

/** What the Format Picture pane shows for a picture. */
export function pictureOf(tool: Press, name = "Picture 1"): PressPicture {
	return held(objectNamed(tool, name).picture, name, "picture");
}

export function chartOf(tool: Press, name = "Chart 1"): PressChart {
	return held(objectNamed(tool, name).chart, name, "chart");
}

export function smartartOf(tool: Press, name = "Diagram 1"): PressSmartArt {
	return held(objectNamed(tool, name).smartart, name, "SmartArt graphic");
}

export function equationOf(tool: Press, number = 1): PressEquation {
	return held(objectNamed(tool, `Equation ${number}`).equation, `Equation ${number}`, "equation");
}

/** The kind of each object, in the order of the state. */
export function kinds(tool: Press): string[] {
	return tool.state().objects.map((object) => object.kind);
}

// Saved pictures

/** An image part of a saved document. */
export interface SavedImage {
	readonly path: string;
	readonly bytes: Uint8Array;
	readonly info: ImageInfo;
}

function imageAt(docx: Docx, path: string | null | undefined): SavedImage {
	if (path === null || path === undefined) throw new Error("The picture refers to no image part");
	const bytes = docx.bytes(path);
	return { path, bytes, info: imageInfo(bytes) };
}

/** A saved picture and the image its a:blip embeds, which is the one it shows, an SVG's PNG copy included. */
export function savedPicture(
	docx: Docx,
	name = "Picture 1",
): { object: DocxObject; image: SavedImage } {
	const object = objectNamed(docx, name);
	return { object, image: imageAt(docx, object.part) };
}

/** Saves and reads Picture 1. */
export async function savePicture(tool: Press) {
	return savedPicture(await saveDocx(tool));
}

/** The a:blip of a saved picture; throws when it has none. */
export function blipOf(object: DocxObject): XmlElement {
	const blip = find(object.graphic, "pic:blipFill/a:blip");
	if (blip === undefined) throw new Error(`${object.name} has no pic:blipFill/a:blip`);
	return blip;
}

/** The SVG image in the asvg:svgBlip of a saved picture's a:blip; throws when it has none. */
export function savedSvg(docx: Docx, name: string): SavedImage {
	const [svg] = descendants(blipOf(objectNamed(docx, name)), "asvg:svgBlip");
	if (svg === undefined) throw new Error(`${name}'s a:blip has no asvg:svgBlip`);
	return imageAt(docx, docx.related(docx.main, svg.attributes["r:embed"] ?? ""));
}

/** A saved picture's crop: a:srcRect's l, t, r and b in thousandths of a percent, 0 where it has none. */
export function srcRect(object: DocxObject) {
	const rect = find(object.graphic, "pic:blipFill/a:srcRect")?.attributes ?? {};
	const side = (name: string) => Number(rect[name] ?? 0);
	return { l: side("l"), t: side("t"), r: side("r"), b: side("b") };
}

/** The tolerance of an a:srcRect value along a side the whole picture is `length` points long: 0.1 pt, and never less than 10. */
export function cropTolerance(length: number): number {
	return Math.max(10, (0.1 / length) * 100_000);
}

/** The effects in a saved picture's a14:imgEffect list, such as a14:brightnessContrast. */
export function imageEffects(object: DocxObject): XmlElement[] {
	return descendants(blipOf(object), "a14:imgEffect").flatMap((effect) => [...effect.children]);
}

/** An attribute of a saved picture's effect, such as bright of a14:brightnessContrast: 0 when the effect leaves it out, undefined without the effect. */
export function effectValue(
	object: DocxObject,
	effect: string,
	attribute: string,
): number | undefined {
	const found = imageEffects(object).find((each) => each.name === effect);
	return found === undefined ? undefined : Number(found.attributes[attribute] ?? 0);
}

/** The names of a saved picture's artistic effects, such as a14:artisticBlur. */
export function artisticEffects(object: DocxObject): string[] {
	return imageEffects(object)
		.map((effect) => effect.name)
		.filter((name) => name.startsWith("a14:artistic"));
}

/** Expects a saved image to be `picture`'s: a PNG of its size, with each half in its colour. */
export function expectSamePicture(image: SavedImage, picture: MadePicture): void {
	const { width, height, left, right } = picture;
	expect(image.info, "the image's format and size").toEqual({ format: "png", width, height });
	const pixels = decodePng(image.bytes);
	expect(pixels.colour(width / 4, height / 2), "the left half").toBe(left);
	expect(pixels.colour((width * 3) / 4, height / 2), "the right half").toBe(right);
}

// Charts

/** A new document with a chart inserted, a clustered column chart unless given, and Chart 1 selected, as a click on it does. */
export async function newWithChart(type = "Clustered Column"): Promise<Press> {
	const tool = await newDocument();
	await tool.run("chart.insert", { type });
	await selectObjects(tool, "Chart 1");
	return tool;
}

/** A document made as chart.docx is: Chart 1 of one series, its data also in an embedded workbook. */
export function makeChartDocument(values: Random) {
	const [series = "", name = ""] = words(values, 2);
	const categories = words(values, values.int(3, 6), [series, name]);
	const data = categories.map(() => values.int(1, 99));
	const chart = { categories, series, values: data };
	const bytes = writeDocx({
		blocks: [{ text: [{ object: { name: "Chart 1", ...GRAPHIC, chart } }] }],
	});
	return { file: { name: `${name.toLowerCase()}.docx`, bytes }, categories, series, values: data };
}

/** The path of the chart part Chart 1 of a saved document refers to. */
export function chartPart(docx: Docx): string {
	return held(objectNamed(docx, "Chart 1").part, "Chart 1", "chart with a part");
}

/** Saves and reads Chart 1's c:chartSpace. */
export async function saveChart(tool: Press): Promise<XmlElement> {
	const docx = await saveDocx(tool);
	return docx.xml(chartPart(docx));
}

// SmartArt

/** A new document with a SmartArt graphic of `layout`, its Text Pane lines set to `lines` when given, and Diagram 1 selected as a whole. */
export async function newWithSmartArt(layout: string, lines?: readonly string[]): Promise<Press> {
	const tool = await newDocument();
	await tool.run("smartart.insert", { layout });
	if (lines !== undefined) await tool.run("smartart.set-text", { text: lines.join("\n") });
	await selectObjects(tool, "Diagram 1");
	return tool;
}

/** Text Pane lines at the top level, but `lowered`, counting from 1, one level in. */
export function linesOf(texts: readonly string[], lowered = 0) {
	return texts.map((text, index) => ({ text, level: index + 1 === lowered ? 2 : 1 }));
}

/** The own line of each shape that shows one, in line order. */
export function shapeTexts(smartart: PressSmartArt): (string | undefined)[] {
	return lineShapes(smartart).map((shape) => shape.lines[0]?.text);
}

/** The shape that shows a Text Pane line, from 1; throws when none does. */
export function shapeOf(tool: Press, line: number): PressSmartArtShape {
	const found = smartartOf(tool).shapes.find((shape) => shape.line === line);
	if (found === undefined) throw new Error(`No shape shows line ${line}`);
	return found;
}

/** The relationships of the parts Diagram 1's dgm:relIds names, and of the drawing part. */
export function diagramParts(
	docx: Docx,
): Record<"data" | "layout" | "quickStyle" | "colours" | "drawing", Relationship | undefined> {
	const ids = objectNamed(docx, "Diagram 1").graphic.attributes;
	const relationships = docx.relationships(docx.main);
	const byId = (id: string) => relationships.find((each) => each.id === ids[id]);
	return {
		data: byId("r:dm"),
		layout: byId("r:lo"),
		quickStyle: byId("r:qs"),
		colours: byId("r:cs"),
		drawing: relationships.find((each) => each.type.endsWith("/diagramDrawing")),
	};
}

// Equations

/** Letters that stand for themselves in an equation. */
export const LETTERS: readonly string[] = [..."abcfghkmnpqrstuvwxyz"];

/** `count` letters unlike each other. */
export function letters(values: Random, count: number): string[] {
	return values.shuffle(LETTERS).slice(0, count);
}

/** A new document with a new empty equation being edited, as Alt+= makes it. */
export async function newWithEquation(): Promise<Press> {
	const tool = await newDocument();
	await tool.run("insert.equation");
	return tool;
}

/** Types into the equation being edited. */
export async function type(tool: Press, ...texts: string[]): Promise<void> {
	for (const text of texts) await tool.run("text.type", { text });
}

/** Presses Right Arrow. */
export async function pressRight(tool: Press): Promise<void> {
	await tool.run("text.move", { to: "character-right" });
}

/** The m:oMath elements of a saved document's body, in order. */
export function savedMaths(docx: Docx): XmlElement[] {
	return descendants(docx.document, "m:oMath");
}

/** Saves and reads the document's one m:oMath. */
export async function saveMaths(tool: Press): Promise<XmlElement> {
	const maths = savedMaths(await saveDocx(tool));
	expect(maths, "the m:oMath elements").toHaveLength(1);
	return maths[0] as XmlElement;
}

/** Expects an object of the state or a saved one to be as wide and high as `size`, within 0.1 pt. */
export function expectSize(
	object: Parameters<typeof expectFrame>[0],
	size: { readonly width: number; readonly height: number },
): void {
	expectFrame(object, { width: size.width, height: size.height });
}
