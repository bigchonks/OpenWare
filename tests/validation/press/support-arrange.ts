import { inflateSync } from "node:zlib";
import { expect } from "vitest";
import type { HeadlessFile } from "../../../packages/tool-sdk/src/headless/index.ts";
import type { Random } from "../../harness/seed.ts";
import {
	type Docx,
	type DocxObject,
	descendants,
	dialogSettings,
	expectNear,
	makeShapes,
	numberAt,
	type ObjectSpec,
	objectNamed,
	type Press,
	png,
	shapes,
	TOLERANCE,
	textIn,
	word,
	writeDocx,
	type XmlElement,
} from "./support.ts";

// What the arrange and ink tests (press.move-resize to press.ink-convert) share: frames, documents
// with objects made for the run, how a saved drawing is placed, ink and the figures of a PDF.

/** Saved lengths in EMU per point. */
export const EMU = 12_700;

export interface Frame {
	readonly left: number;
	readonly top: number;
	readonly width: number;
	readonly height: number;
}

/** The A4 page of every document here, and the area between its margins. */
export const PAGE: Frame = { left: 0, top: 0, width: 595.3, height: 841.9 };
export const MARGINS: Frame = { left: 72, top: 72, width: 451.3, height: 697.9 };

export const right = (frame: Frame) => frame.left + frame.width;
export const bottom = (frame: Frame) => frame.top + frame.height;

export function centre(frame: Frame): { x: number; y: number } {
	return { x: frame.left + frame.width / 2, y: frame.top + frame.height / 2 };
}

export function moved(frame: Frame, dx: number, dy: number): Frame {
	return { ...frame, left: frame.left + dx, top: frame.top + dy };
}

/** The frame that bounds `frames`. */
export function bounds(...frames: readonly Frame[]): Frame {
	const left = Math.min(...frames.map((frame) => frame.left));
	const top = Math.min(...frames.map((frame) => frame.top));
	const width = Math.max(...frames.map(right)) - left;
	return { left, top, width, height: Math.max(...frames.map(bottom)) - top };
}

/** The place a side of `size` at `from` moves to, from `min` up to an end at `max`, at least 20 pt away. */
export function movedTo(values: Random, from: number, size: number, [min, max]: [number, number]) {
	for (let tries = 0; tries < 10_000; tries++) {
		const to = values.int(min, Math.floor(max - size));
		if (Math.abs(to - from) >= 20) return to;
	}
	throw new Error("There is no place 20 pt away");
}

// Documents

export interface ArrangedDocument {
	readonly file: HeadlessFile;
	/** The text of its one paragraph. */
	readonly text: string;
	/** The names of its three objects from back to front. */
	readonly order: readonly [string, string, string];
	/** An object's frame on the page. */
	frame(name: string): Frame;
}

function frameOf(object: ObjectSpec | undefined): Frame {
	if (object?.left === undefined || object.top === undefined) throw new Error("It does not float");
	const { left, top, width, height } = object;
	return { left, top, width, height };
}

/** A document like shapes.docx: Rectangle 1, Oval 2 and Text Box 3 at places, of sizes and in a drawing order drawn from `values`. */
export function arranged(values: Random): ArrangedDocument {
	const made = makeShapes(values);
	const objects = values.shuffle(made.objects);
	const [back = "", middle = "", front = ""] = objects.map((object) => object.name);
	const { text } = made.paragraph(1);
	return {
		file: { name: made.file.name, bytes: writeDocx(shapes(text, objects)) },
		text,
		order: [back, middle, front],
		frame: (name) => frameOf(objects.find((object) => object.name === name)),
	};
}

export interface PictureDocument {
	readonly file: HeadlessFile;
	/** The texts of paragraphs 1 and 3. */
	readonly before: string;
	readonly after: string;
	/** Picture 1's size in points, its file's own. */
	readonly width: number;
	readonly height: number;
}

/** A document like picture.docx: a line of text, a paragraph holding only Picture 1 in line at its own size, and another line. */
export function pictured(values: Random): PictureDocument {
	const [first, second] = [word(values), word(values)];
	const [before, after] = [`${first} below.`, `${second} above.`];
	const [across, down] = [values.int(50, 120) * 4, values.int(50, 100) * 4];
	const colour = values.pick(["#FF0000", "#0000FF", "#00FF00"]);
	const picture = { name: "made.png", bytes: png(across, down, () => colour) };
	const [width, height] = [across * 0.75, down * 0.75];
	const object = { name: "Picture 1", width, height, picture };
	const bytes = writeDocx({ blocks: [before, { text: [{ object }] }, after] });
	return { file: { name: `${first.toLowerCase()}.docx`, bytes }, before, after, width, height };
}

/** Draws a shape as a drag from the top-left to the bottom-right corner of `frame` and returns its name. */
export async function drawFrame(tool: Press, shape: string, frame: Frame): Promise<string> {
	const [x, y, toX, toY] = [frame.left, frame.top, right(frame), bottom(frame)];
	return (await tool.run("shape.draw", { shape, x, y, toX, toY })) as string;
}

// Expectations

/** The frame the state gives the object named `name`. */
export function stateFrame(tool: Press, name: string): Frame {
	const { left, top, width, height } = objectNamed(tool, name);
	return { left, top, width, height };
}

export function expectDisabled(tool: Press, ...commands: readonly string[]): void {
	expect(tool.state().disabled).toEqual(expect.arrayContaining([...commands]));
}

export function expectEnabled(tool: Press, ...commands: readonly string[]): void {
	const { disabled } = tool.state();
	expect(commands.filter((command) => disabled.includes(command))).toEqual([]);
}

/** Expects an angle in degrees within `tolerance`, a whole turn counting as none, so 359.9 is near 0. */
export function expectAngle(
	actual: number,
	expected: number,
	tolerance: number,
	label: string,
): void {
	const apart = ((((actual - expected) % 360) + 540) % 360) - 180;
	expect(
		Math.abs(apart),
		`${label}: ${actual}, not ${expected} within ${tolerance}`,
	).toBeLessThanOrEqual(tolerance);
}

/** Expects the dialog of `command` to show `expected`, after typing `settings` into it when given; numbers within 0.1. */
export async function expectDialog(
	tool: Press,
	command: string,
	expected: Readonly<Record<string, unknown>>,
	settings?: Readonly<Record<string, unknown>>,
): Promise<void> {
	const shown = await dialogSettings(tool, command, settings);
	for (const [name, value] of Object.entries(expected)) {
		if (typeof value === "number") {
			expectNear(Number(shown[name] ?? Number.NaN), value, TOLERANCE.length, name);
		} else expect(shown[name], `${command} shows ${name}`).toBe(value);
	}
}

// Saved drawings

/** Whether an attribute is on: 1 or true. */
export function flagged(element: XmlElement | undefined, name: string): boolean {
	return ["1", "true"].includes(element?.attributes[name] ?? "");
}

/** Everything below `element`. */
function everyElement(element: XmlElement): XmlElement[] {
	return element.children.flatMap((child) => [child, ...everyElement(child)]);
}

/** The elements below `element` with a name, whatever their prefix, such as brush for inkml:brush. */
export function elementsNamed(element: XmlElement | undefined, local: string): XmlElement[] {
	if (element === undefined) return [];
	return everyElement(element).filter((each) => each.name.split(":").pop() === local);
}

export interface SavedAxis {
	/** relativeFrom. */
	readonly from: string;
	/** wp:posOffset in points. */
	readonly offset?: number;
	/** wp:align. */
	readonly align?: string;
	/** wp14:pctPosHOffset or wp14:pctPosVOffset in percent. */
	readonly percent?: number;
}

/**
 * Expects a floating saved object to be placed on an axis as `expected` says. The wp:positionH or
 * wp:positionV may stand in an mc:AlternateContent, as one with a wp14 percentage does, whose
 * mc:Choice comes first.
 */
export function expectAxis(object: DocxObject, axis: "H" | "V", expected: SavedAxis): void {
	const name = `${object.name}'s wp:position${axis}`;
	const position = descendants(object.xml, `wp:position${axis}`)[0];
	expect(position?.attributes.relativeFrom, `${name} relativeFrom`).toBe(expected.from);
	const written = (child: string) => textIn(descendants(position, child)[0]).trim();
	const number = (child: string, scale: number) =>
		written(child) === "" ? undefined : Number(written(child)) / scale;
	if (expected.align !== undefined) expect(written("wp:align"), name).toBe(expected.align);
	if (expected.offset !== undefined) {
		expectNear(number("wp:posOffset", EMU), expected.offset, TOLERANCE.length, `${name} offset`);
	}
	if (expected.percent !== undefined) {
		const percent = number(`wp14:pctPos${axis}Offset`, 1000);
		expectNear(percent, expected.percent, 0.1, `${name} percent`);
	}
}

/** Expects a saved anchor's distances from text in points; one left out counts as 0. */
export function expectDistances(
	object: DocxObject,
	distances: Readonly<Record<"T" | "B" | "L" | "R", number>>,
): void {
	for (const [side, points] of Object.entries(distances)) {
		const written = (numberAt(object.xml, `dist${side}`) ?? 0) / EMU;
		expectNear(written, points, TOLERANCE.length, `${object.name}'s dist${side}`);
	}
}

/** The names of a saved document's floating objects by relativeHeight, the smallest first. */
export function savedOrder(docx: Docx): string[] {
	const height = (object: DocxObject) => numberAt(object.xml, "relativeHeight") ?? Number.NaN;
	const floating = docx.objects.filter((object) => object.wrapping !== "in-line");
	return floating.sort((one, other) => height(one) - height(other)).map((object) => object.name);
}

// Ink

export type Point = readonly [number, number];

/** Two horizontal strokes drawn from `values`, far enough apart for a path round one to leave the other out. */
export function twoStrokes(values: Random): [Point[], Point[]] {
	const row = (top: number, low: number): Point[] => {
		const [y, from] = [values.int(top, low), values.int(80, 220)];
		return [
			[from, y],
			[from + values.int(150, 300), y],
		];
	};
	return [row(120, 300), row(380, 700)];
}

/** The leftmost and rightmost x of a stroke's points. */
export function span(points: readonly Point[]): [number, number] {
	const xs = points.map(([x]) => x);
	return [Math.min(...xs), Math.max(...xs)];
}

/** The closed path round `frame` from its top-left corner. */
export function outline(frame: Frame): Point[] {
	const { left, top } = frame;
	const [far, low] = [right(frame), bottom(frame)];
	return [
		[left, top],
		[far, top],
		[far, low],
		[left, low],
		[left, top],
	];
}

/** Every stroke of the document's ink objects. */
export function strokesIn(tool: Press): (readonly Point[])[] {
	return tool.state().objects.flatMap((object) => [...(object.ink?.strokes ?? [])]);
}

export interface SavedInk {
	readonly name: string;
	readonly contentType: string;
	/** The brush's colour as #RRGGBB. */
	readonly colour: string;
	/** The brush's width in millimetres. */
	readonly width: number;
	/** A brush transparency above 0, or the highlighter's maskPen raster operation. */
	readonly transparent: boolean;
}

const MILLIMETRES: Record<string, number> = {
	cm: 10,
	mm: 1,
	in: 25.4,
	pt: 25.4 / 72,
	px: 25.4 / 96,
};

function brushOf(ink: XmlElement): Omit<SavedInk, "name" | "contentType"> {
	const brushes = elementsNamed(ink, "brush");
	const reference = (elementsNamed(ink, "trace")[0]?.attributes.brushRef ?? "").replace(/^#/, "");
	const brush = brushes.find((each) => each.attributes["xml:id"] === reference) ?? brushes[0];
	const property = (name: string) =>
		elementsNamed(brush, "brushProperty").find((each) => each.attributes.name === name)?.attributes;
	const width = property("width");
	return {
		colour: (property("color")?.value ?? "").toUpperCase(),
		width: Number(width?.value ?? Number.NaN) * (MILLIMETRES[width?.units ?? "cm"] ?? Number.NaN),
		transparent:
			Number(property("transparency")?.value ?? 0) > 0 || property("rasterOp")?.value === "maskPen",
	};
}

/** The ink of a saved document's wp:anchor drawings in the order of the text: each content part and the brush of its first stroke. */
export function savedInk(docx: Docx): SavedInk[] {
	return docx.objects
		.filter((object) => object.xml.name === "wp:anchor")
		.flatMap((object) =>
			elementsNamed(object.xml, "contentPart").map((part) => {
				const path = docx.related(docx.main, part.attributes["r:id"] ?? "") ?? "";
				const contentType = docx.contentType(path) ?? "";
				return { name: object.name, contentType, ...brushOf(docx.xml(path)) };
			}),
		);
}

// A PDF's figures

/** The PDF's objects as text: the file with its streams' data left out, then the objects of each object stream. */
function pdfObjects(bytes: Uint8Array): string {
	const source = Buffer.from(bytes).toString("latin1");
	const pieces: string[] = [];
	let kept = 0;
	for (const match of source.matchAll(/(?<![A-Za-z])stream\r?\n/g)) {
		if (match.index < kept) continue;
		const start = match.index + match[0].length;
		const end = source.indexOf("endstream", start);
		if (end < 0) break;
		const head = source.slice(Math.max(kept, source.lastIndexOf("obj", match.index)), match.index);
		pieces.push(source.slice(kept, match.index));
		if (/\/Type\s*\/ObjStm/.test(head)) {
			const data = bytes.subarray(start, end);
			const plain = /\/FlateDecode/.test(head) ? inflateSync(data) : data;
			pieces.push(Buffer.from(plain).toString("latin1"));
		}
		kept = end + "endstream".length;
	}
	return [...pieces, source.slice(kept)].join("\n");
}

const PDF_TOKEN =
	/<<|>>|\/[^\s\0()<>[\]{}/%]*|\((?:\\[\s\S]|[^\\()]|\((?:\\[\s\S]|[^\\()])*\))*\)|<[\dA-Fa-f\s]*>/g;
const PDF_ESCAPES: Record<string, string> = { n: "\n", r: "\r", t: "\t", b: "\b", f: "\f" };

/** The text of a literal or hexadecimal PDF string: UTF-16BE after its byte order mark, else as Latin-1. */
function pdfText(written: string): string {
	const inside = written.slice(1, -1);
	const raw = written.startsWith("<")
		? Buffer.from(inside.replace(/\s/g, ""), "hex").toString("latin1")
		: inside.replace(/\\(?:([0-7]{1,3})|\r?\n|([\s\S]))/g, (_, octal?: string, char?: string) =>
				octal === undefined
					? (PDF_ESCAPES[char ?? ""] ?? char ?? "")
					: String.fromCharCode(Number.parseInt(octal, 8)),
			);
	if (!raw.startsWith("\u00FE\u00FF")) return raw;
	return new TextDecoder("utf-16be").decode(Buffer.from(raw.slice(2), "latin1"));
}

/** What a PDF's structure holds: whether it is tagged, and each Figure element's alternative text, empty without one. */
export function pdfFigures(bytes: Uint8Array): { tagged: boolean; figures: string[] } {
	const source = pdfObjects(bytes);
	const open: string[][] = [[]];
	const dictionaries: string[][] = [];
	for (const [token] of source.matchAll(PDF_TOKEN)) {
		if (token === "<<") open.push([]);
		else if (token === ">>") dictionaries.push(open.pop() ?? []);
		else open.at(-1)?.push(token);
	}
	const after = (tokens: string[], key: string) => tokens[tokens.indexOf(key) + 1] ?? "";
	const figures = dictionaries
		.filter((tokens) => tokens.includes("/S") && after(tokens, "/S") === "/Figure")
		.map((tokens) => (tokens.includes("/Alt") ? pdfText(after(tokens, "/Alt")) : ""));
	const tagged = /\/StructTreeRoot\b/.test(source) && /\/Marked\s+true/.test(source);
	return { tagged, figures };
}
