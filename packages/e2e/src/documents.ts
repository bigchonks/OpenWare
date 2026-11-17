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
	type PDFObject,
	type PDFPage,
	PDFRawStream,
	PDFString,
} from "pdf-lib";

export interface PdfPageSummary {
	/** Text shown on the page, from its content and the forms it draws, with spaces collapsed. */
	text: string;
	/** Clockwise rotation in degrees: 0, 90, 180 or 270. */
	rotation: number;
	width: number;
	height: number;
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
	const reading: Reading = { formTexts: new Map(), formsLeft: MAX_FORMS_READ };
	return {
		pages: pages.map((page) => summarizePage(page, reading)),
		title: document.getTitle(),
		author: document.getAuthor(),
		bookmarks: readOutline(document.catalog, numbers),
	};
}

function summarizePage(page: PDFPage, reading: Reading): PdfPageSummary {
	const { width, height } = page.getSize();
	const drawn: Drawn = { pieces: [], marks: 0 };
	const scope: Scope = { resources: page.node.Resources(), drawn, depth: 0, reading };
	readContent(streamText(page.node.Contents()), scope);
	return {
		text: drawn.pieces.join(" ").replace(/\s+/g, " ").trim(),
		rotation: ((page.getRotation().angle % 360) + 360) % 360,
		width,
		height,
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

// Content stream reading: just enough of the PDF operator syntax to collect shown text and count
// drawing operations, following forms drawn with Do.

interface Drawn {
	pieces: string[];
	marks: number;
}

/** What the pages of one PDF share while it is read. */
interface Reading {
	/** The content of each form read so far, decoded once however often it is drawn. */
	formTexts: Map<PDFRawStream, string>;
	/** How many more forms are read; past it a Do still counts as a mark. */
	formsLeft: number;
}

type Token =
	| { type: "string"; value: string }
	| { type: "name"; value: string }
	| { type: "op"; value: string }
	| { type: "[" | "]" | "other" };

const SHOWS_TEXT = new Set(["Tj", "'", '"', "TJ"]);
const PAINTS = new Set(["S", "s", "f", "F", "f*", "B", "B*", "b", "b*", "sh", "EI"]);
const MAX_FORM_DEPTH = 8;
// Forms can draw forms, so a file of a few hundred bytes can ask for billions of reads. The limit
// is far above a real document's: one laid out many pages to a sheet reads one form for each page.
const MAX_FORMS_READ = 100_000;

function readContent(source: string, scope: Scope): void {
	let last: Token | undefined;
	let array: string[] | null = null;
	for (const token of lex(source)) {
		if (token.type === "[") array = [];
		else if (token.type === "]") {
			last = { type: "string", value: (array ?? []).join("") };
			array = null;
		} else if (token.type === "string" && array !== null) array.push(token.value);
		else if (token.type === "op") {
			apply(token.value, last, scope);
			last = undefined;
		} else last = token;
	}
}

interface Scope {
	resources: PDFDict | undefined;
	drawn: Drawn;
	depth: number;
	reading: Reading;
}

function apply(operator: string, operand: Token | undefined, scope: Scope): void {
	if (SHOWS_TEXT.has(operator) && operand?.type === "string") {
		scope.drawn.pieces.push(operand.value);
		scope.drawn.marks++;
	} else if (PAINTS.has(operator)) scope.drawn.marks++;
	else if (operator === "Do" && operand?.type === "name") {
		scope.drawn.marks++;
		drawForm(operand.value, scope);
	}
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
	readContent(formText(form, reading), {
		...scope,
		resources: own instanceof PDFDict ? own : resources,
		depth: depth + 1,
	});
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
	if (/^[+\-.\d]/.test(word) || (word.length === 1 && "{})>".includes(word)))
		return { type: "other" };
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
