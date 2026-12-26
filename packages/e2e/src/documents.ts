import { readFile } from "node:fs/promises";
import type { Download } from "@playwright/test";
import { unzipSync } from "fflate";
import {
	decodePDFRawStream,
	PDFArray,
	PDFDict,
	PDFDocument,
	PDFHexString,
	PDFName,
	PDFNumber,
	type PDFObject,
	type PDFPage,
	PDFRawStream,
	PDFString,
} from "pdf-lib";

export interface PdfPageSummary {
	/**
	 * Text shown on the page, from its content and the forms it draws, with spaces collapsed. Text
	 * in a font with a ToUnicode CMap is mapped through it, so an embedded font's glyph codes read
	 * as the characters they show; text in a font without one is its string's bytes as Latin-1.
	 */
	text: string;
	/** Clockwise rotation in degrees: 0, 90, 180 or 270. */
	rotation: number;
	width: number;
	height: number;
	/** Where each text starts, in points from the page's lower left corner before its rotation. */
	textStarts: [x: number, y: number][];
	/** How many drawing operations the page has: text, paths, shadings, images and forms. */
	marks: number;
}

export interface PdfBookmark {
	title: string;
	/** The page it points to, counted from 1, or null when it points nowhere. */
	page: number | null;
	children: PdfBookmark[];
}

export interface PdfSummary {
	pages: PdfPageSummary[];
	title: string | undefined;
	author: string | undefined;
	bookmarks: PdfBookmark[];
}

export interface ZipEntry {
	name: string;
	bytes: Uint8Array;
}

/** The bytes of a finished download. */
export async function downloadBytes(download: Download): Promise<Uint8Array> {
	return new Uint8Array(await readFile(await download.path()));
}

/** The files in a ZIP archive, without directory entries. */
export function zipEntries(bytes: Uint8Array): ZipEntry[] {
	return Object.entries(unzipSync(bytes))
		.filter(([name]) => !name.endsWith("/"))
		.map(([name, data]) => ({ name, bytes: data }));
}

/** The facts tests check in a PDF: page text, rotation and size, metadata and bookmarks. */
export async function pdfSummary(bytes: Uint8Array): Promise<PdfSummary> {
	const document = await PDFDocument.load(bytes, { updateMetadata: false });
	const pages = document.getPages();
	const numbers = new Map(pages.map((page, index) => [page.ref.toString(), index + 1]));
	const reading: Reading = { formTexts: new Map(), formsLeft: MAX_FORMS_READ, fonts: new Map() };
	return {
		pages: pages.map((page) => summarizePage(page, reading)),
		title: document.getTitle(),
		author: document.getAuthor(),
		bookmarks: readOutline(document.catalog, numbers),
	};
}

function summarizePage(page: PDFPage, reading: Reading): PdfPageSummary {
	const { x, y, width, height } = page.getMediaBox();
	const drawn: Drawn = { pieces: [], starts: [], marks: 0 };
	const toPage: Matrix = [1, 0, 0, 1, -x, -y];
	const text: TextState = { font: null, toPage, leading: 0, line: UNMOVED, saved: [] };
	const scope: Scope = { resources: page.node.Resources(), drawn, text, depth: 0, reading };
	readContent(streamText(page.node.Contents()), scope);
	return {
		text: drawn.pieces.join(" ").replace(/\s+/g, " ").trim(),
		rotation: ((page.getRotation().angle % 360) + 360) % 360,
		width,
		height,
		textStarts: drawn.starts,
		marks: drawn.marks,
	};
}

function streamText(contents: PDFObject | undefined): string {
	if (contents instanceof PDFArray) {
		return Array.from({ length: contents.size() }, (_, index) =>
			streamText(contents.lookup(index)),
		).join("\n");
	}
	if (!(contents instanceof PDFRawStream)) return "";
	return Buffer.from(decodePDFRawStream(contents).decode()).toString("latin1");
}

// Content stream reading: just enough of the PDF operator syntax to collect shown text, where it
// starts and how many drawing operations there are, following forms drawn with Do and what q and Q
// save and restore: the font Tf selects and the matrix cm changes.

/** A PDF matrix: a point (x, y) goes to (ax + cy + e, bx + dy + f). */
type Matrix = readonly [a: number, b: number, c: number, d: number, e: number, f: number];

const UNMOVED: Matrix = [1, 0, 0, 1, 0, 0];

/** The matrix that does `first` and then `second`. */
function then(first: Matrix, second: Matrix): Matrix {
	const [a, b, c, d, e, f] = first;
	const [A, B, C, D, E, F] = second;
	const [x, y] = [e * A + f * C + E, e * B + f * D + F];
	return [a * A + b * C, a * B + b * D, c * A + d * C, c * B + d * D, x, y];
}

interface Drawn {
	pieces: string[];
	starts: [x: number, y: number][];
	marks: number;
}

/** What the pages of one PDF share while it is read. */
interface Reading {
	/** The content of each form read so far, decoded once however often it is drawn. */
	formTexts: Map<PDFRawStream, string>;
	/** How many more forms are read; past it a Do still counts as a mark. */
	formsLeft: number;
	/** Each font selected so far and its ToUnicode CMap, read once; null for a font without one. */
	fonts: Map<PDFDict, ToUnicode | null>;
}

/** The part of the graphics state the reading follows. */
interface Graphics {
	/** Null for no font selected, or a font without a ToUnicode CMap, whose text stays as it is. */
	font: ToUnicode | null;
	/** From the content's own space to the page's. */
	toPage: Matrix;
	/** How far down the next line of text starts. */
	leading: number;
}

/** That state with the matrix of the current line of text, and what q saved. */
interface TextState extends Graphics {
	line: Matrix;
	saved: Graphics[];
}

type Token =
	| { type: "string"; value: string }
	| { type: "name"; value: string }
	| { type: "op"; value: string }
	| { type: "number"; value: number }
	| { type: "[" | "]" | "other" };

/** An operand: a token, or an array's strings, such as the text TJ shows. */
type Operand = Token | { type: "array"; value: string[] };

const SHOWS_TEXT = new Set(["Tj", "'", '"', "TJ"]);
const PAINTS = new Set(["S", "s", "f", "F", "f*", "B", "B*", "b", "b*", "sh", "EI"]);
const MAX_FORM_DEPTH = 8;
// Forms can draw forms, so a file of a few hundred bytes can ask for billions of reads. The limit
// is far above a real document's: one laid out many pages to a sheet reads one form for each page.
const MAX_FORMS_READ = 100_000;
/** The operands kept before an operator: cm and Tm, which need most, read six. */
const OPERANDS_KEPT = 6;

function readContent(source: string, scope: Scope): void {
	const operands: Operand[] = [];
	let array: string[] | null = null;
	for (const token of lex(source)) {
		if (token.type === "[") array = [];
		else if (token.type === "]") {
			operands.push({ type: "array", value: array ?? [] });
			array = null;
		} else if (token.type === "string" && array !== null) array.push(token.value);
		else if (token.type === "op") {
			apply(token.value, operands, scope);
			operands.length = 0;
		} else operands.push(token);
		if (operands.length > OPERANDS_KEPT) operands.shift();
	}
}

interface Scope {
	resources: PDFDict | undefined;
	drawn: Drawn;
	text: TextState;
	depth: number;
	reading: Reading;
}

function apply(operator: string, operands: readonly Operand[], scope: Scope): void {
	const last = operands.at(-1);
	const { text } = scope;
	place(operator, operands, text);
	if (SHOWS_TEXT.has(operator)) showText(last, scope);
	else if (PAINTS.has(operator)) scope.drawn.marks++;
	else if (operator === "Do" && last?.type === "name") {
		scope.drawn.marks++;
		drawForm(last.value, scope);
	} else if (operator === "Tf") selectFont(operands.at(-2), scope);
	else if (operator === "q") {
		text.saved.push({ font: text.font, toPage: text.toPage, leading: text.leading });
	} else if (operator === "Q") Object.assign(text, text.saved.pop());
}

/** What the operators that move the drawing or the text do; the others leave both where they are. */
function place(operator: string, operands: readonly Operand[], text: TextState): void {
	const numbers = operands.map((each) => (each.type === "number" ? each.value : 0));
	const [a = 1, b = 0, c = 0, d = 1, e = 0, f = 0] = numbers;
	const [x = 0, y = 0] = numbers.slice(-2);
	const move = (right: number, up: number) => {
		text.line = then([1, 0, 0, 1, right, up], text.line);
	};
	if (operator === "cm") text.toPage = then([a, b, c, d, e, f], text.toPage);
	else if (operator === "BT") text.line = UNMOVED;
	else if (operator === "Tm") text.line = [a, b, c, d, e, f];
	else if (operator === "TL") text.leading = numbers.at(-1) ?? 0;
	else if (operator === "Td") move(x, y);
	else if (operator === "TD") {
		text.leading = -y;
		move(x, y);
	} else if (["T*", "'", '"'].includes(operator)) move(0, -text.leading);
}

/** Text shown by Tj, ', " or TJ, each string mapped through the current font's ToUnicode CMap. */
function showText(operand: Operand | undefined, scope: Scope): void {
	const strings =
		operand?.type === "string" ? [operand.value] : operand?.type === "array" ? operand.value : null;
	if (strings === null) return;
	const { font, line, toPage } = scope.text;
	const [, , , , x, y] = then(line, toPage);
	scope.drawn.starts.push([x, y]);
	scope.drawn.pieces.push(strings.map((each) => (font ? unicodeOf(each, font) : each)).join(""));
	scope.drawn.marks++;
}

/** Tf: the font the resources name becomes the current one. */
function selectFont(operand: Operand | undefined, scope: Scope): void {
	if (operand?.type !== "name") return;
	const fonts = scope.resources?.lookup(PDFName.of("Font"));
	const font = fonts instanceof PDFDict ? fonts.lookup(PDFName.of(operand.value)) : undefined;
	scope.text.font = font instanceof PDFDict ? toUnicodeOf(font, scope.reading) : null;
}

function toUnicodeOf(font: PDFDict, reading: Reading): ToUnicode | null {
	if (reading.fonts.has(font)) return reading.fonts.get(font) ?? null;
	const stream = font.lookup(PDFName.of("ToUnicode"));
	let cmap: ToUnicode | null = null;
	try {
		cmap = stream instanceof PDFRawStream ? readCMap(streamText(stream)) : null;
	} catch {
		// A CMap that cannot be decoded maps nothing: the font's text stays as it is.
	}
	reading.fonts.set(font, cmap);
	return cmap;
}

function drawForm(name: string, scope: Scope): void {
	const { resources, depth, reading } = scope;
	const forms = resources?.lookup(PDFName.of("XObject"));
	const form = forms instanceof PDFDict ? forms.lookup(PDFName.of(name)) : undefined;
	if (!(form instanceof PDFRawStream) || depth >= MAX_FORM_DEPTH) return;
	if (form.dict.lookup(PDFName.of("Subtype")) !== PDFName.of("Form")) return;
	if (reading.formsLeft <= 0) return;
	reading.formsLeft--;
	const own = form.dict.lookup(PDFName.of("Resources"));
	const matrix = form.dict.lookup(PDFName.of("Matrix"));
	const [a = 1, b = 0, c = 0, d = 1, e = 0, f = 0] =
		matrix instanceof PDFArray ? matrix.asArray().map((_, at) => numberOf(matrix.lookup(at))) : [];
	const toPage = then([a, b, c, d, e, f], scope.text.toPage);
	// A form starts with the text state it is drawn in, and what it changes ends with it.
	readContent(formText(form, reading), {
		...scope,
		resources: own instanceof PDFDict ? own : resources,
		text: { ...scope.text, toPage, saved: [] },
		depth: depth + 1,
	});
}

function numberOf(value: PDFObject | undefined): number {
	return value instanceof PDFNumber ? value.asNumber() : 0;
}

function formText(form: PDFRawStream, reading: Reading): string {
	let text = reading.formTexts.get(form);
	if (text === undefined) {
		text = streamText(form);
		reading.formTexts.set(form, text);
	}
	return text;
}

interface Cursor {
	source: string;
	at: number;
}

function* lex(source: string): Generator<Token> {
	const cursor = { source, at: 0 };
	while (cursor.at < source.length) {
		const token = nextToken(cursor);
		if (token !== null) yield token;
	}
}

function nextToken(cursor: Cursor): Token | null {
	const { source, at } = cursor;
	const char = source.charAt(at);
	if (/[\s\0]/.test(char)) {
		cursor.at++;
		return null;
	}
	if (char === "%") {
		const end = source.slice(at).search(/[\r\n]/);
		cursor.at = end === -1 ? source.length : at + end;
		return null;
	}
	if (source.startsWith("<<", at) || source.startsWith(">>", at)) {
		cursor.at += 2;
		return null;
	}
	if (char === "(" || char === "<") {
		cursor.at++;
		return { type: "string", value: char === "(" ? readLiteral(cursor) : readHex(cursor) };
	}
	if (char === "[" || char === "]") {
		cursor.at++;
		return { type: char };
	}
	return readWord(cursor);
}

function readWord(cursor: Cursor): Token {
	const match = /^\/?[^\s\0()<>[\]{}/%]*/.exec(cursor.source.slice(cursor.at, cursor.at + 256));
	const word = match?.[0] || cursor.source.charAt(cursor.at);
	cursor.at += word.length;
	if (word.startsWith("/")) return { type: "name", value: word.slice(1) };
	if (/^[+\-.\d]/.test(word)) return { type: "number", value: Number(word) || 0 };
	if (word.length === 1 && "{})>".includes(word)) return { type: "other" };
	if (word === "ID") skipInlineImage(cursor);
	return { type: "op", value: word === "ID" ? "EI" : word };
}

function skipInlineImage(cursor: Cursor): void {
	const end = cursor.source.slice(cursor.at).search(/\sEI(?=[\s\0]|$)/);
	cursor.at = end === -1 ? cursor.source.length : cursor.at + end + 3;
}

const ESCAPES: Record<string, string> = { n: "\n", r: "\r", t: "\t", b: "\b", f: "\f" };

function readLiteral(cursor: Cursor): string {
	let depth = 1;
	let text = "";
	while (cursor.at < cursor.source.length) {
		const char = cursor.source.charAt(cursor.at++);
		if (char === "\\") text += readEscape(cursor);
		else if (char === ")" && --depth === 0) return text;
		else {
			if (char === "(") depth++;
			text += char;
		}
	}
	return text;
}

function readEscape(cursor: Cursor): string {
	const octal = /^[0-7]{1,3}/.exec(cursor.source.slice(cursor.at, cursor.at + 3))?.[0];
	if (octal !== undefined) {
		cursor.at += octal.length;
		return String.fromCharCode(Number.parseInt(octal, 8));
	}
	const char = cursor.source.charAt(cursor.at++);
	if (char === "\r" && cursor.source.charAt(cursor.at) === "\n") cursor.at++;
	if (char === "\r" || char === "\n") return "";
	return ESCAPES[char] ?? char;
}

function readHex(cursor: Cursor): string {
	const end = cursor.source.indexOf(">", cursor.at);
	const stop = end === -1 ? cursor.source.length : end;
	const digits = cursor.source.slice(cursor.at, stop).replace(/[^0-9a-fA-F]/g, "");
	cursor.at = stop + 1;
	const pairs = (digits.length % 2 === 0 ? digits : `${digits}0`).match(/../g) ?? [];
	return pairs.map((pair) => String.fromCharCode(Number.parseInt(pair, 16))).join("");
}

// ToUnicode CMaps: what a font's character codes show, read with the content stream's lexer. Codes
// and the strings they map from are byte strings, each byte one character, as the lexer reads them.

/** A range of codes, lowest and highest, as byte strings of one length. */
interface CodeRange {
	readonly low: string;
	readonly high: string;
}

/** A bfrange: its codes map to `to` counted up from `low`, or to each of an array's strings in turn. */
interface CodeSpan extends CodeRange {
	readonly to: string | readonly string[];
}

interface ToUnicode {
	/** The codespace ranges, which say how many bytes each code takes. */
	readonly codespace: CodeRange[];
	/** The length of the shortest codespace range's codes, which a code in none of them takes. */
	shortest: number;
	/** The text of each code bfchar maps, and of each code a bfrange mapped once it is looked up. */
	readonly codes: Map<string, string>;
	readonly spans: CodeSpan[];
}

type CMapEntry = string | readonly string[];

/** A section of the CMap that is read: its end operator and how many entries each of its lines has. */
interface Section {
	readonly kind: "codespace" | "char" | "range";
	readonly end: string;
	readonly size: number;
}

const SECTIONS: Record<string, Section> = {
	begincodespacerange: { kind: "codespace", end: "endcodespacerange", size: 2 },
	beginbfchar: { kind: "char", end: "endbfchar", size: 2 },
	beginbfrange: { kind: "range", end: "endbfrange", size: 3 },
};

function readCMap(source: string): ToUnicode {
	const cmap: ToUnicode = { codespace: [], shortest: 1, codes: new Map(), spans: [] };
	let section: Section | undefined;
	let entries: CMapEntry[] = [];
	let array: string[] | null = null;
	for (const token of lex(source)) {
		if (token.type === "op") {
			if (token.value === section?.end) addEntries(cmap, section, entries);
			section = SECTIONS[token.value];
			entries = [];
		} else if (token.type === "[") array = [];
		else if (token.type === "]") {
			entries.push(array ?? []);
			array = null;
		} else if (token.type === "string") (array ?? entries).push(token.value);
	}
	if (cmap.codespace.length === 0) cmap.codespace.push(impliedCodespace(cmap));
	cmap.shortest = cmap.codespace.reduce(
		(least, range) => Math.min(least, range.low.length),
		Number.POSITIVE_INFINITY,
	);
	return cmap;
}

function addEntries(cmap: ToUnicode, section: Section, entries: readonly CMapEntry[]): void {
	for (let at = 0; at + section.size <= entries.length; at += section.size) {
		const [low, high, to] = entries.slice(at, at + section.size);
		// A code is one or more bytes; an empty one, or a range whose ends differ in length, is no code.
		if (typeof low !== "string" || typeof high !== "string" || low === "") continue;
		if (section.kind === "char") cmap.codes.set(low, utf16(high));
		else if (high.length !== low.length) continue;
		else if (section.kind === "codespace") cmap.codespace.push({ low, high });
		else if (to !== undefined) cmap.spans.push({ low, high, to });
	}
}

/** Without codespace ranges, codes are as long as those the CMap maps from: two bytes for <0041>. */
function impliedCodespace(cmap: ToUnicode): CodeRange {
	const length = (cmap.codes.keys().next().value ?? cmap.spans[0]?.low ?? "\0").length;
	return { low: "\0".repeat(length), high: "\xff".repeat(length) };
}

/** A shown string's text: its codes as the codespace splits it, each mapped, or its own bytes when unmapped. */
function unicodeOf(bytes: string, cmap: ToUnicode): string {
	let text = "";
	let at = 0;
	while (at < bytes.length) {
		const code = bytes.slice(at, at + codeLength(bytes, at, cmap));
		text += lookUp(code, cmap) ?? code;
		at += code.length;
	}
	return text;
}

/** The length of the code at `at`: that of the codespace range it falls in, else the shortest range's. */
function codeLength(bytes: string, at: number, cmap: ToUnicode): number {
	const found = cmap.codespace.find((range) =>
		inCodespace(bytes.slice(at, at + range.low.length), range),
	);
	return found?.low.length ?? cmap.shortest;
}

/** Whether each byte of `code` is between the range's bytes in its place, as codespace ranges count. */
function inCodespace(code: string, range: CodeRange): boolean {
	if (code.length !== range.low.length) return false;
	for (let index = 0; index < code.length; index++) {
		const byte = code.charCodeAt(index);
		if (byte < range.low.charCodeAt(index) || byte > range.high.charCodeAt(index)) return false;
	}
	return true;
}

function lookUp(code: string, cmap: ToUnicode): string | undefined {
	const known = cmap.codes.get(code);
	if (known !== undefined) return known;
	// Byte strings of one length compare as the numbers they are.
	const span = cmap.spans.find(
		(each) => code.length === each.low.length && each.low <= code && code <= each.high,
	);
	if (span === undefined) return undefined;
	const offset = codeNumber(code) - codeNumber(span.low);
	const to = typeof span.to === "string" ? span.to : span.to[offset];
	if (to === undefined) return undefined;
	const text = typeof span.to === "string" ? countedUp(utf16(to), offset) : utf16(to);
	cmap.codes.set(code, text);
	return text;
}

function codeNumber(code: string): number {
	let number = 0;
	for (let index = 0; index < code.length; index++) number = number * 256 + code.charCodeAt(index);
	return number;
}

/** `text` with its last UTF-16 unit counted up by `offset`, as a bfrange's codes after its first map. */
function countedUp(text: string, offset: number): string {
	if (text === "") return text;
	return text.slice(0, -1) + String.fromCharCode(text.charCodeAt(text.length - 1) + offset);
}

/** Big-endian UTF-16 bytes as text; an odd number of bytes, which is no UTF-16, as the bytes themselves. */
function utf16(bytes: string): string {
	if (bytes.length % 2 !== 0) return bytes;
	let text = "";
	for (let at = 0; at < bytes.length; at += 2) {
		text += String.fromCharCode(bytes.charCodeAt(at) * 256 + bytes.charCodeAt(at + 1));
	}
	return text;
}

// Bookmarks: the outline tree, with each item's destination resolved to a page number.

const MAX_BOOKMARKS = 1000;

function readOutline(catalog: PDFDict, numbers: Map<string, number>): PdfBookmark[] {
	const outlines = catalog.lookup(PDFName.of("Outlines"));
	if (!(outlines instanceof PDFDict)) return [];
	return outlineItems(outlines, { catalog, numbers, seen: new Set() });
}

interface Outline {
	catalog: PDFDict;
	numbers: Map<string, number>;
	seen: Set<PDFDict>;
}

function outlineItems(parent: PDFDict, outline: Outline): PdfBookmark[] {
	const items: PdfBookmark[] = [];
	let item = parent.lookup(PDFName.of("First"));
	while (item instanceof PDFDict && !outline.seen.has(item) && outline.seen.size < MAX_BOOKMARKS) {
		outline.seen.add(item);
		items.push({
			title: textOf(item.lookup(PDFName.of("Title"))),
			page: destinationPage(item, outline),
			children: outlineItems(item, outline),
		});
		item = item.lookup(PDFName.of("Next"));
	}
	return items;
}

function destinationPage(item: PDFDict, outline: Outline): number | null {
	const action = item.lookup(PDFName.of("A"));
	const target =
		item.lookup(PDFName.of("Dest")) ??
		(action instanceof PDFDict ? action.lookup(PDFName.of("D")) : undefined);
	const destination = resolveNamed(target, outline.catalog);
	const page = destination instanceof PDFArray ? destination.get(0) : undefined;
	return page === undefined ? null : (outline.numbers.get(page.toString()) ?? null);
}

/** A named destination looked up in the catalog's Dests dictionary or Dests name tree. */
function resolveNamed(target: PDFObject | undefined, catalog: PDFDict): PDFObject | undefined {
	const key =
		target instanceof PDFName ? target.decodeText() : isText(target) ? textOf(target) : null;
	if (key === null) return target;
	const dests = catalog.lookup(PDFName.of("Dests"));
	const names = catalog.lookup(PDFName.of("Names"));
	const tree = names instanceof PDFDict ? names.lookup(PDFName.of("Dests")) : undefined;
	const found =
		(dests instanceof PDFDict ? dests.lookup(PDFName.of(key)) : undefined) ??
		(tree instanceof PDFDict ? searchNameTree(tree, key, 0) : undefined);
	return found instanceof PDFDict ? found.lookup(PDFName.of("D")) : found;
}

function searchNameTree(node: PDFDict, key: string, depth: number): PDFObject | undefined {
	const names = node.lookup(PDFName.of("Names"));
	if (names instanceof PDFArray) {
		for (let index = 0; index + 1 < names.size(); index += 2) {
			if (textOf(names.lookup(index)) === key) return names.lookup(index + 1);
		}
	}
	const kids = node.lookup(PDFName.of("Kids"));
	if (!(kids instanceof PDFArray) || depth >= MAX_FORM_DEPTH) return undefined;
	for (let index = 0; index < kids.size(); index++) {
		const kid = kids.lookup(index);
		const found = kid instanceof PDFDict ? searchNameTree(kid, key, depth + 1) : undefined;
		if (found !== undefined) return found;
	}
	return undefined;
}

function isText(value: PDFObject | undefined): value is PDFString | PDFHexString {
	return value instanceof PDFString || value instanceof PDFHexString;
}

function textOf(value: PDFObject | undefined): string {
	return isText(value) ? value.decodeText() : "";
}
