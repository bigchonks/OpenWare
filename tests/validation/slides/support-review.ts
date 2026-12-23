import { inflateSync } from "node:zlib";
import { type PdfPageSummary, type PdfSummary, pdfSummary } from "@openware/e2e/documents";
import { expect } from "vitest";
import type {
	HeadlessFile,
	SlidesAccessibilityIssue,
	SlidesAccessibilityReport,
	SlidesSaveOptions,
} from "../../../packages/tool-sdk/src/headless/index.ts";
import type { Random } from "../../harness/seed.ts";
import {
	type DeckSpec,
	descendants,
	type MadeDeck,
	type MadeShape,
	makeDeck,
	objectNames,
	type Pptx,
	type PptxSlide,
	type ShapeSpec,
	type SlideSpec,
	type Slides,
	shapeNamed,
	slideAt,
	word,
	writePptx,
	type XmlElement,
} from "./support.ts";

// What the tests of part H (slides.undo to slides.search) need beyond support.ts: decks varied
// for the run, exports, and the files they give read as the criteria read them. PNG pictures are
// decoded with node:zlib; JPEG and GIF files are read from their headers only, as the tests
// package has no decoder for their pixels; a PDF's text comes from pdfSummary and its structure
// tree from the small reader below.

// Decks

/** How far Paste and Duplicate move a copy right and down from the last one, in points (11.67). */
export const STEP = 35 / 3;

/** A made deck's file name without .pptx, as its exports are named. */
export function stem(deck: MadeDeck): string {
	return deck.file.name.replace(/\.pptx$/, "");
}

/** The deck written again from `spec`, under the same name. */
export function remade(deck: MadeDeck, spec: DeckSpec): MadeDeck {
	return { ...deck, spec, file: { name: deck.file.name, bytes: writePptx(spec) } };
}

/** The deck's spec with each slide passed through `change`, with its position from 1. */
export function changedSpec(
	deck: MadeDeck,
	change: (slide: SlideSpec, position: number) => SlideSpec,
): DeckSpec {
	return { ...deck.spec, slides: deck.spec.slides.map((slide, index) => change(slide, index + 1)) };
}

const byPlace = (a: MadeShape, b: MadeShape) => a.top - b.top || a.left - b.left;

/**
 * A made deck whose third slide's shapes are drawn in the order of their top edges, then their
 * left edges, so its reading order is the one the accessibility check expects and it gives no
 * Check reading order tip. `shapes` is that order.
 */
export function orderedDeck(values: Random, options: { slides?: number } = {}): MadeDeck {
	const deck = makeDeck(values, options);
	const shapes = [...deck.shapes].sort(byPlace);
	const specs = shapes.map(({ text, ...shape }): ShapeSpec => (text ? { ...shape, text } : shape));
	const spec = changedSpec(deck, (slide, position) =>
		position === 3 ? { ...slide, shapes: specs } : slide,
	);
	return { ...remade(deck, spec), shapes };
}

/** The made deck's first two slide 3 shapes: the first holds a word, as Box does; the second none, as Circle. */
export function boxAndCircle(deck: MadeDeck): [MadeShape, MadeShape] {
	const [box, circle] = [...deck.shapes].sort((a, b) => b.text.length - a.text.length);
	if (box === undefined || circle === undefined) throw new Error("The deck has two shapes");
	return [box, circle];
}

/** A phrase of two made-up words, the second in lower case, unlike the words of `taken`. */
export function phrase(values: Random, taken: readonly string[] = []): string {
	const words = taken.flatMap((each) => each.split(" "));
	const first = word(values, words);
	return `${first} ${word(values, [...words, first]).toLowerCase()}`;
}

/** The names of the objects of the slide at `position` that are not among `before`, in drawing order. */
export function addedNames(tool: Slides, position: number, before: readonly string[]): string[] {
	return objectNames(slideAt(tool, position)).filter((name) => !before.includes(name));
}

/** The issues of an accessibility report, with only the fields the criteria read. */
export function issuesOf(report: unknown): SlidesAccessibilityIssue[] {
	return (report as SlidesAccessibilityReport).issues.map(({ kind, severity, slide, object }) => ({
		kind,
		severity,
		slide,
		object,
	}));
}

/** Review > Check Accessibility: what the Accessibility pane then lists. */
export async function checkAccessibility(tool: Slides): Promise<SlidesAccessibilityIssue[]> {
	return issuesOf(await tool.run("review.check-accessibility"));
}

// Exports

/** Exports as the export dialogs do: save() with a format and the dialog's options. */
export function exported(tool: Slides, options: SlidesSaveOptions): Promise<HeadlessFile> {
	return tool.save({ ...options });
}

/** A PDF exported with `options` and read: its file name and pdfSummary's pages. */
export async function exportedPdf(
	tool: Slides,
	options: SlidesSaveOptions = {},
): Promise<{ name: string; pdf: PdfSummary }> {
	const file = await exported(tool, { format: "pdf", ...options });
	return { name: file.name, pdf: await pdfSummary(file.bytes) };
}

/** Text without white space, so words placed apart or with spacing of their own still compare. */
function squash(text: string): string {
	return text.replace(/\s+/g, "");
}

/** Whether a page holds `text`, white space aside. */
export function holds(page: PdfPageSummary | undefined, text: string): boolean {
	return squash(page?.text ?? "").includes(squash(text));
}

/** Expects page `index` (from 0) to hold each of `texts`, white space aside; with `ordered`, in that order. */
export function expectPage(
	pdf: PdfSummary,
	index: number,
	texts: readonly string[],
	ordered = false,
): void {
	const page = squash(pdf.pages[index]?.text ?? "");
	let from = 0;
	for (const text of texts) {
		const at = page.indexOf(squash(text), ordered ? from : 0);
		const label = `page ${index + 1} holds ${text}${ordered ? " after the texts before it" : ""}`;
		expect(at, label).toBeGreaterThanOrEqual(0);
		from = at + squash(text).length;
	}
}

/** Expects every page to be `width` x `height` points, within 0.1 pt. */
export function expectPageSizes(pdf: PdfSummary, width: number, height: number): void {
	for (const [index, page] of pdf.pages.entries()) {
		const size = [page.width, page.height].map((side) => Math.round(side * 10) / 10);
		expect(size, `page ${index + 1}'s size`).toEqual([width, height]);
	}
}

// PNG pictures

export interface Picture {
	readonly width: number;
	readonly height: number;
	/** Each pixel's red, green, blue and alpha from 0 to 255, row by row from the top-left. */
	readonly rgba: Uint8Array;
}

interface PngHeader {
	width: number;
	height: number;
	depth: number;
	colourType: number;
	interlaced: boolean;
	palette: Uint8Array;
	transparency: Uint8Array | null;
}

/** A PNG being decoded: its header, its inflated data and the pixels read so far. */
interface PngReading {
	readonly header: PngHeader;
	readonly data: Uint8Array;
	readonly out: Uint8Array;
}

const CHANNELS: Readonly<Record<number, number>> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
/** Each interlace pass's first column and row and its steps across and down. */
const ADAM7: readonly (readonly number[])[] = [
	[0, 0, 8, 8],
	[4, 0, 8, 8],
	[0, 4, 4, 8],
	[2, 0, 4, 4],
	[0, 2, 2, 4],
	[1, 0, 2, 2],
	[0, 1, 1, 2],
];

/** Whether `bytes` start as a PNG file does. */
export function isPng(bytes: Uint8Array): boolean {
	return SIGNATURE.every((byte, index) => bytes[index] === byte);
}

/** Whether `bytes` start as a JPEG file does: SOI, then a marker. */
export function isJpeg(bytes: Uint8Array): boolean {
	return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}

function readHeader(view: DataView, at: number, header: PngHeader): void {
	header.width = view.getUint32(at);
	header.height = view.getUint32(at + 4);
	header.depth = view.getUint8(at + 8);
	header.colourType = view.getUint8(at + 9);
	header.interlaced = view.getUint8(at + 12) === 1;
}

/** A PNG file's header and its image data, inflated; throws when it is not a PNG. */
function pngChunks(bytes: Uint8Array): { header: PngHeader; data: Uint8Array } {
	if (!isPng(bytes)) throw new Error("Not a PNG file: its signature is wrong");
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const header: PngHeader = {
		...{ width: 0, height: 0, depth: 8, colourType: 2, interlaced: false },
		...{ palette: new Uint8Array(), transparency: null },
	};
	const parts: Uint8Array[] = [];
	for (let at = 8; at + 8 <= bytes.length; ) {
		const length = view.getUint32(at);
		const kind = new TextDecoder().decode(bytes.subarray(at + 4, at + 8));
		const data = bytes.subarray(at + 8, at + 8 + length);
		if (kind === "IHDR") readHeader(view, at + 8, header);
		else if (kind === "PLTE") header.palette = data;
		else if (kind === "tRNS") header.transparency = data;
		else if (kind === "IDAT") parts.push(data);
		else if (kind === "IEND") break;
		at += 12 + length;
	}
	return { header, data: new Uint8Array(inflateSync(Buffer.concat(parts))) };
}

function paeth(left: number, up: number, upLeft: number): number {
	const p = left + up - upLeft;
	const [a, b, c] = [Math.abs(p - left), Math.abs(p - up), Math.abs(p - upLeft)];
	if (a <= b && a <= c) return left;
	return b <= c ? up : upLeft;
}

/** Undoes one row's filter in place, given the row above, already unfiltered, and the bytes per pixel. */
function unfilterRow(kind: number, row: Uint8Array, above: Uint8Array, step: number): void {
	for (let i = 0; i < row.length; i++) {
		const left = i >= step ? (row[i - step] ?? 0) : 0;
		const up = above[i] ?? 0;
		const upLeft = i >= step ? (above[i - step] ?? 0) : 0;
		const add = [0, left, up, (left + up) >> 1, paeth(left, up, upLeft)][kind];
		if (add === undefined) throw new Error(`PNG filter ${kind} is unknown`);
		row[i] = ((row[i] ?? 0) + add) & 0xff;
	}
}

/** The raw sample at index `n` of a row, at the PNG's bit depth. */
function sample(row: Uint8Array, n: number, depth: number): number {
	if (depth === 8) return row[n] ?? 0;
	if (depth === 16) return ((row[2 * n] ?? 0) << 8) | (row[2 * n + 1] ?? 0);
	const bit = n * depth;
	return ((row[bit >> 3] ?? 0) >> (8 - depth - (bit & 7))) & ((1 << depth) - 1);
}

/** A raw sample scaled to 0 to 255. */
function scaled(value: number, depth: number): number {
	return depth === 16 ? value >> 8 : Math.round((value * 255) / ((1 << depth) - 1));
}

/** Whether raw grey or RGB samples are the colour tRNS makes transparent. */
function keyed(header: PngHeader, raw: readonly number[]): boolean {
	const key = header.transparency;
	if (key === null || header.colourType === 3 || key.length < raw.length * 2) return false;
	const view = new DataView(key.buffer, key.byteOffset, key.byteLength);
	return raw.every((value, index) => view.getUint16(index * 2) === value);
}

/** The RGBA of the pixel at column `x` of an unfiltered row. */
function pixelAt(header: PngHeader, row: Uint8Array, x: number): number[] {
	const channels = CHANNELS[header.colourType] ?? 3;
	const raw = Array.from({ length: channels }, (_, c) =>
		sample(row, x * channels + c, header.depth),
	);
	if (header.colourType === 3) {
		const index = raw[0] ?? 0;
		const [r = 0, g = 0, b = 0] = header.palette.subarray(index * 3, index * 3 + 3);
		return [r, g, b, header.transparency?.[index] ?? 255];
	}
	const [first = 0, second = 0, third = 0, fourth = 0] = raw.map((v) => scaled(v, header.depth));
	const opaque = keyed(header, raw) ? 0 : 255;
	if (header.colourType === 0) return [first, first, first, opaque];
	if (header.colourType === 4) return [first, first, first, second];
	if (header.colourType === 2) return [first, second, third, opaque];
	return [first, second, third, fourth];
}

/** Reads one interlace pass, or the whole image, from `at` in the data; returns where it ends. */
function readPass(png: PngReading, at: number, pass: readonly number[]): number {
	const { header, data, out } = png;
	const [x0 = 0, y0 = 0, dx = 1, dy = 1] = pass;
	const columns = Math.ceil((header.width - x0) / dx);
	const rows = Math.ceil((header.height - y0) / dy);
	if (columns <= 0 || rows <= 0) return at;
	const bits = (CHANNELS[header.colourType] ?? 3) * header.depth;
	const length = Math.ceil((columns * bits) / 8);
	let above = new Uint8Array(length);
	let next = at;
	for (let y = 0; y < rows; y++) {
		const row = data.slice(next + 1, next + 1 + length);
		unfilterRow(data[next] ?? 0, row, above, Math.max(1, bits >> 3));
		for (let x = 0; x < columns; x++) {
			out.set(pixelAt(header, row, x), ((y0 + y * dy) * header.width + x0 + x * dx) * 4);
		}
		above = row;
		next += 1 + length;
	}
	return next;
}

/** A PNG file's pixels; throws when it is not a PNG. */
export function decodePng(bytes: Uint8Array): Picture {
	const { header, data } = pngChunks(bytes);
	const png: PngReading = { header, data, out: new Uint8Array(header.width * header.height * 4) };
	const passes = header.interlaced ? ADAM7 : [[0, 0, 1, 1]];
	passes.reduce((at, pass) => readPass(png, at, pass), 0);
	return { width: header.width, height: header.height, rgba: png.out };
}

const hex = (value: number) => value.toString(16).padStart(2, "0").toUpperCase();

/** The pixel at `x`, `y`, counted in whole pixels from the top-left, as #RRGGBB. */
export function colourAt(picture: Picture, x: number, y: number): string {
	const at = (Math.floor(y) * picture.width + Math.floor(x)) * 4;
	return `#${[0, 1, 2].map((channel) => hex(picture.rgba[at + channel] ?? 0)).join("")}`;
}

/** The pixel showing a point of the slide given in points, on a picture of `scale` pixels per point. */
export function colourAtPoint(
	picture: Picture,
	[x, y]: readonly [number, number],
	scale: number,
): string {
	return colourAt(picture, x * scale, y * scale);
}

/** The centre of a shape, in points. */
export function centre(shape: MadeShape): [number, number] {
	return [shape.left + shape.width / 2, shape.top + shape.height / 2];
}

/**
 * A point inside a shape holding one centred word, clear of its outline and its word: 15 % of
 * its width from its left edge and 20 % of its height from its top edge, in points.
 */
export function clearOfText(shape: MadeShape): [number, number] {
	return [shape.left + shape.width * 0.15, shape.top + shape.height * 0.2];
}

// JPEG and GIF headers

/** A JPEG file's width and height in pixels, from its frame header (SOFn); throws when it is not a JPEG. */
export function jpegSize(bytes: Uint8Array): { width: number; height: number } {
	if (!isJpeg(bytes)) throw new Error("Not a JPEG file: it does not start with SOI");
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	let at = 2;
	while (at + 4 <= bytes.length) {
		if (bytes[at] !== 0xff) throw new Error(`Not a JPEG marker at byte ${at}`);
		const marker = bytes[at + 1] ?? 0;
		const frame = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
		if (frame) return { height: view.getUint16(at + 5), width: view.getUint16(at + 7) };
		const standalone = marker === 0xff || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8);
		at += marker === 0xff ? 1 : standalone ? 2 : 2 + view.getUint16(at + 2);
	}
	throw new Error("The JPEG file has no frame header (SOFn)");
}

export interface GifFrame {
	/** How long it shows, in seconds, from its Graphic Control Extension; 0 without one. */
	readonly delay: number;
	/** Whether its Graphic Control Extension names a transparent colour. */
	readonly transparent: boolean;
	readonly left: number;
	readonly top: number;
	readonly width: number;
	readonly height: number;
}

export interface Gif {
	/** The logical screen's width and height in pixels. */
	readonly width: number;
	readonly height: number;
	/** The NETSCAPE2.0 loop count, 0 for looping forever, or null when the file has none and plays once. */
	readonly loops: number | null;
	readonly frames: readonly GifFrame[];
}

/** The index after the data sub-blocks that start at `at`. */
function skipBlocks(bytes: Uint8Array, at: number): number {
	let next = at;
	while (next < bytes.length && (bytes[next] ?? 0) !== 0) next += (bytes[next] ?? 0) + 1;
	return next + 1;
}

interface GifReading {
	readonly bytes: Uint8Array;
	readonly view: DataView;
	control: { delay: number; transparent: boolean } | null;
	loops: number | null;
	readonly frames: GifFrame[];
}

/** Reads the extension at `at` (0x21); returns where it ends. */
function gifExtension(gif: GifReading, at: number): number {
	const label = gif.bytes[at + 1];
	if (label === 0xf9) {
		const packed = gif.bytes[at + 3] ?? 0;
		gif.control = {
			delay: gif.view.getUint16(at + 4, true) / 100,
			transparent: (packed & 1) === 1,
		};
	} else if (label === 0xff) {
		const name = new TextDecoder().decode(gif.bytes.subarray(at + 3, at + 14));
		const block = at + 14;
		const looping = gif.bytes[block] === 3 && gif.bytes[block + 1] === 1;
		if (/^(NETSCAPE2\.0|ANIMEXTS1\.0)$/.test(name) && looping) {
			gif.loops = gif.view.getUint16(block + 2, true);
		}
	}
	return skipBlocks(gif.bytes, at + 2);
}

/** Reads the image whose descriptor (0x2C) is at `at`; returns where it ends. */
function gifImage(gif: GifReading, at: number): number {
	const packed = gif.bytes[at + 9] ?? 0;
	const local = packed & 0x80 ? 3 * 2 ** ((packed & 7) + 1) : 0;
	gif.frames.push({
		delay: gif.control?.delay ?? 0,
		transparent: gif.control?.transparent ?? false,
		left: gif.view.getUint16(at + 1, true),
		top: gif.view.getUint16(at + 3, true),
		width: gif.view.getUint16(at + 5, true),
		height: gif.view.getUint16(at + 7, true),
	});
	gif.control = null;
	// The descriptor, the local colour table, the LZW code size, then the data's sub-blocks.
	return skipBlocks(gif.bytes, at + 10 + local + 1);
}

/** A GIF file's screen size, loop count and frames, read from its headers; throws when it is not a GIF. */
export function readGif(bytes: Uint8Array): Gif {
	const signature = new TextDecoder().decode(bytes.subarray(0, 6));
	if (signature !== "GIF89a" && signature !== "GIF87a") throw new Error("Not a GIF file");
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const packed = bytes[10] ?? 0;
	const global = packed & 0x80 ? 3 * 2 ** ((packed & 7) + 1) : 0;
	const gif: GifReading = { bytes, view, control: null, loops: null, frames: [] };
	let at = 13 + global;
	while (at < bytes.length && bytes[at] !== 0x3b) {
		if (bytes[at] === 0x21) at = gifExtension(gif, at);
		else if (bytes[at] === 0x2c) at = gifImage(gif, at);
		else throw new Error(`Not a GIF block at byte ${at}`);
	}
	const [width, height] = [view.getUint16(6, true), view.getUint16(8, true)];
	return { width, height, loops: gif.loops, frames: gif.frames };
}

// A PDF's structure tree

/** A value read from a PDF: a dictionary, an array, a name, a string, or another word such as true or R. */
type PdfValue = Map<string, PdfValue> | PdfValue[] | { name: string } | { text: string } | string;

const DELIMITER = /[\s\0()<>[\]{}/%]/;
const ESCAPES: Readonly<Record<string, string>> = { n: "\n", r: "\r", t: "\t", b: "\b", f: "\f" };

interface Lexer {
	readonly source: string;
	at: number;
}

/** The text of an escape after its backslash in a literal string. */
function escaped(lexer: Lexer): string {
	const octal = /^[0-7]{1,3}/.exec(lexer.source.slice(lexer.at, lexer.at + 3))?.[0];
	if (octal !== undefined) {
		lexer.at += octal.length;
		return String.fromCharCode(Number.parseInt(octal, 8));
	}
	const char = lexer.source.charAt(lexer.at++);
	if (char === "\r" && lexer.source.charAt(lexer.at) === "\n") lexer.at++;
	if (char === "\r" || char === "\n") return "";
	return ESCAPES[char] ?? char;
}

function literalString(lexer: Lexer): string {
	let depth = 1;
	let text = "";
	while (lexer.at < lexer.source.length) {
		const char = lexer.source.charAt(lexer.at++);
		if (char === "\\") text += escaped(lexer);
		else if (char === ")" && --depth === 0) return text;
		else {
			if (char === "(") depth++;
			text += char;
		}
	}
	return text;
}

function hexString(lexer: Lexer): string {
	const end = lexer.source.indexOf(">", lexer.at);
	const stop = end < 0 ? lexer.source.length : end;
	const digits = lexer.source.slice(lexer.at, stop).replace(/[^0-9a-fA-F]/g, "");
	lexer.at = stop + 1;
	const pairs = `${digits}${digits.length % 2 ? "0" : ""}`.match(/../g) ?? [];
	return pairs.map((pair) => String.fromCharCode(Number.parseInt(pair, 16))).join("");
}

function skipSpaceAndComments(lexer: Lexer): void {
	const { source } = lexer;
	for (;;) {
		while (lexer.at < source.length && /[\s\0]/.test(source.charAt(lexer.at))) lexer.at++;
		if (source.charAt(lexer.at) !== "%") return;
		while (lexer.at < source.length && !/[\r\n]/.test(source.charAt(lexer.at))) lexer.at++;
	}
}

/** The next token: <<, >>, [ or ], a name, a string or another word; null at the end. */
function token(lexer: Lexer): PdfValue | null {
	skipSpaceAndComments(lexer);
	const { source } = lexer;
	if (lexer.at >= source.length) return null;
	const two = source.slice(lexer.at, lexer.at + 2);
	if (two === "<<" || two === ">>") {
		lexer.at += 2;
		return two;
	}
	const char = source.charAt(lexer.at++);
	if (char === "(") return { text: literalString(lexer) };
	if (char === "<") return { text: hexString(lexer) };
	if ("[]{})>".includes(char)) return char;
	const start = lexer.at - 1;
	while (lexer.at < source.length && !DELIMITER.test(source.charAt(lexer.at))) lexer.at++;
	const word = source.slice(start, lexer.at);
	return char === "/" ? { name: word.slice(1) } : word;
}

/** The value that starts with `first`, arrays and dictionaries read whole; each dictionary is also added to `found`. */
function value(
	lexer: Lexer,
	first: PdfValue | null,
	found: Map<string, PdfValue>[],
): PdfValue | null {
	if (first === "[") {
		const items: PdfValue[] = [];
		for (let next = token(lexer); next !== null && next !== "]"; next = token(lexer)) {
			const item = value(lexer, next, found);
			if (item !== null) items.push(item);
		}
		return items;
	}
	if (first !== "<<") return first;
	const entries = new Map<string, PdfValue>();
	found.push(entries);
	for (let key = token(lexer); key !== null && key !== ">>"; key = token(lexer)) {
		const entry = value(lexer, token(lexer), found);
		if (typeof key === "object" && "name" in key && entry !== null) entries.set(key.name, entry);
	}
	return entries;
}

/** The PDF's objects as text: the file with its streams' data left out, then the objects of each object stream. */
function pdfObjectsText(bytes: Uint8Array): string {
	const source = Buffer.from(bytes).toString("latin1");
	const pieces: string[] = [];
	const stream = /(?<![A-Za-z])stream\r?\n/g;
	let kept = 0;
	for (let match = stream.exec(source); match !== null; match = stream.exec(source)) {
		const start = match.index + match[0].length;
		const end = source.indexOf("endstream", start);
		if (end < 0) break;
		const head = source.slice(Math.max(kept, source.lastIndexOf("obj", match.index)), match.index);
		pieces.push(source.slice(kept, match.index));
		if (/\/Type\s*\/ObjStm/.test(head) && /\/FlateDecode/.test(head)) {
			try {
				pieces.push(Buffer.from(inflateSync(bytes.subarray(start, end))).toString("latin1"));
			} catch {
				// An object stream that does not inflate holds nothing the test can read.
			}
		}
		kept = end + "endstream".length;
		stream.lastIndex = kept;
	}
	return [...pieces, source.slice(kept)].join("\n");
}

/** A PDF text string: UTF-16BE after its byte order mark, else PDFDocEncoding, read as Latin-1. */
function decodePdfText(raw: string): string {
	if (!raw.startsWith("þÿ")) return raw;
	const bytes = Uint8Array.from(raw.slice(2), (char) => char.charCodeAt(0));
	return new TextDecoder("utf-16be").decode(bytes);
}

const isName = (entry: PdfValue | undefined, name: string) =>
	typeof entry === "object" && "name" in entry && entry.name === name;

/**
 * What a PDF's structure holds: whether it is tagged (its catalog has a StructTreeRoot and its
 * MarkInfo says Marked true) and the alternative text of each Figure element, in file order.
 */
export function pdfStructure(bytes: Uint8Array): { tagged: boolean; figures: string[] } {
	const lexer: Lexer = { source: pdfObjectsText(bytes), at: 0 };
	const found: Map<string, PdfValue>[] = [];
	for (let next = token(lexer); next !== null; next = token(lexer)) value(lexer, next, found);
	const catalog = found.find((dictionary) => isName(dictionary.get("Type"), "Catalog"));
	const marked = found.some((dictionary) => dictionary.get("Marked") === "true");
	const figures = found
		.filter((dictionary) => isName(dictionary.get("S"), "Figure"))
		.map((dictionary) => dictionary.get("Alt"))
		.flatMap((alt) => (typeof alt === "object" && "text" in alt ? [decodePdfText(alt.text)] : []));
	return { tagged: catalog?.has("StructTreeRoot") === true && marked, figures };
}

// Saved presentations

/** The bytes of the picture a saved slide's shape shows: the part its first a:blip's r:embed names. */
export function pictureBytes(pptx: Pptx, slide: PptxSlide, name: string): Uint8Array {
	const blip = descendants(shapeNamed(slide, name).xml, "a:blip")[0];
	const id = blip?.attributes["r:embed"] ?? "";
	const target = pptx.relationships(slide.path).find((each) => each.id === id)?.target;
	if (target === undefined) throw new Error(`${name} on ${slide.path} shows no picture part`);
	return pptx.bytes(target);
}

function everyElement(element: XmlElement): XmlElement[] {
	return element.children.flatMap((child) => [child, ...everyElement(child)]);
}

/** The first element below `element` whose local name, without its prefix, is `local`, such as decorative for adec:decorative. */
export function elementNamed(element: XmlElement, local: string): XmlElement | undefined {
	return everyElement(element).find((each) => each.name.split(":").pop() === local);
}
