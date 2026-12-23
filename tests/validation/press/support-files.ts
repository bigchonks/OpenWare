import { inflateSync } from "node:zlib";
import { type PdfPageSummary, type PdfSummary, pdfSummary } from "@openware/e2e/documents";
import { expect } from "vitest";
import type {
	HeadlessFile,
	PressCommandResult,
	PressInspection,
	PressPrinted,
	PressSaveOptions,
	PressSent,
	PressShortcut,
} from "../../../packages/tool-sdk/src/headless/index.ts";
import type { Random } from "../../harness/seed.ts";
import {
	type Docx,
	expectNear,
	expectSelected,
	type InlineSpec,
	type MadeChapters,
	makeChapters,
	makeDocument,
	openFile,
	type Press,
	place,
	problemAfter,
	select,
	TOLERANCE,
	word,
	writeDocx,
} from "./support.ts";

// What part A's tests (press.text to press.search) share beyond support.ts: the results of its
// commands, exported PDFs, and seeded documents shaped like extra.docx and review.docx.

// Words and files

/** `count` made-up words with a capital, all different and unlike those of `taken`. */
export function madeWords(values: Random, count: number, taken: readonly string[] = []): string[] {
	const made: string[] = [];
	while (made.length < count) made.push(word(values, [...taken, ...made]));
	return made;
}

/** A file's name without its extension. */
export function stem(file: { readonly name: string }): string {
	return file.name.replace(/\.\w+$/, "");
}

/** A text file's content, a byte order mark left out. */
export function contentOf(file: HeadlessFile): string {
	return new TextDecoder().decode(file.bytes);
}

export function textFile(name: string, content: string): HeadlessFile {
	return { name, bytes: new TextEncoder().encode(content) };
}

/** What Save changes? asks before a command replaces the document `name`. */
export function saveQuestion(name: string): string {
	return `Do you want to save the changes you made to ${name}?`;
}

/** Types text at the start of a body paragraph. */
export async function typeAtStart(tool: Press, paragraph: number, text: string): Promise<void> {
	await place(tool, paragraph);
	await tool.run("text.type", { text });
}

/** Opens an encrypted file, then answers the Password dialog with `password`, or cancels it when that is left out. */
export async function openLocked(
	tool: Press,
	file: HeadlessFile,
	password?: string,
): Promise<void> {
	await tool.open([file]);
	expect(tool.state().waitingForPassword, "the file waiting for its password").toBe(file.name);
	await tool.run("file.open-password", password === undefined ? {} : { password });
}

/** The parts of a saved file that hold `text`, among those that are XML. */
export function partsHolding(docx: Docx, text: string): string[] {
	const written = docx.paths.filter((path) => /\.(xml|rels)$/.test(path));
	return written.filter((path) => docx.text(path).includes(text));
}

/** The text of a paragraph that is bold. */
export function boldIn(paragraph: {
	readonly runs: readonly { readonly text: string; readonly bold: boolean }[];
}): string {
	return paragraph.runs.flatMap((run) => (run.bold ? [run.text] : [])).join("");
}

// Results

/** Sends the document as File > Send To does (file.send-to), to the app `app`. */
export async function sendTo(tool: Press, app: string, as: "docx" | "pdf"): Promise<PressSent> {
	return (await tool.run("file.send-to", { app, as })) as PressSent;
}

/** Inspects the document for the kinds checked at first, as Document Inspector's Inspect does. */
export async function inspect(tool: Press): Promise<PressInspection> {
	return (await tool.run("file.inspect")) as PressInspection;
}

/** Runs one of the Keyboard Shortcuts dialog's commands: the shortcuts it then lists. */
export async function shortcuts(
	tool: Press,
	command: string,
	args: Readonly<Record<string, unknown>> = {},
): Promise<readonly PressShortcut[]> {
	return (await tool.run(command, args)) as readonly PressShortcut[];
}

/** Opens Help > Search and types `text`: the results. */
export async function search(tool: Press, text: string): Promise<readonly PressCommandResult[]> {
	await tool.run("help.search");
	return (await tool.run("help.search-commands", { text })) as readonly PressCommandResult[];
}

/** Other names for the keys of the spec's shortcuts, which a menu may show instead. */
const KEY_NAMES: Readonly<Record<string, readonly string[]>> = {
	ArrowLeft: ["Left"],
	ArrowRight: ["Right"],
	ArrowUp: ["Up"],
	ArrowDown: ["Down"],
	PageUp: ["Page Up", "PgUp"],
	PageDown: ["Page Down", "PgDn"],
	Escape: ["Esc"],
	Delete: ["Del"],
	Space: ["Spacebar"],
	// Shift and one of these keys types the character after it.
	"=": ["+"],
	".": [">"],
	",": ["<"],
	"-": ["_"],
};

/** The modifiers of a set of keys and its last key, as the spec names it. */
function partsOf(keys: string): readonly string[] {
	const [, modifiers = "", key = ""] = /^((?:(?:Ctrl|Alt|Shift) ?\+ ?)*)(.+)$/i.exec(keys) ?? [];
	const known = Object.entries(KEY_NAMES).find(([name, others]) =>
		[name, ...others].some((each) => each.toLowerCase() === key.toLowerCase()),
	);
	const held = modifiers.split(/ ?\+ ?/).filter((each) => each !== "");
	return [...held.sort(), known?.[0] ?? key].map((each) => each.toLowerCase());
}

/** Whether two sets of keys are the same, whatever name a menu gives a key: Alt+Down is Alt+ArrowDown. */
export function sameKeys(one: string, other: string): boolean {
	return partsOf(one).join(" ") === partsOf(other).join(" ");
}

/** The ways to type a shortcut of the spec into Search shortcuts, by each name of its key. */
export function typedKeys(keys: string): string[] {
	const [, modifiers = "", key = ""] = /^((?:(?:Ctrl|Alt|Shift)\+)*)(.+)$/.exec(keys) ?? [];
	return [keys, ...(KEY_NAMES[key] ?? []).map((name) => modifiers + name)];
}

// PDFs

/** Paper sizes in points, upright. */
export const PAPERS = {
	A3: [841.9, 1190.6],
	A4: [595.3, 841.9],
	A5: [419.5, 595.3],
	Letter: [612, 792],
	Legal: [612, 1008],
} as const;

/** The settings Export to PDF and Print share. */
type PressPdfSettings = Pick<
	PressSaveOptions,
	"range" | "pages" | "parity" | "perSheet" | "paper" | "markup"
>;

export interface MadePdf {
	readonly name: string;
	readonly bytes: Uint8Array;
	readonly pdf: PdfSummary;
}

/** Exports as Export to PDF does, with its default settings but for `options`. */
export async function exportedPdf(tool: Press, options: PressSaveOptions = {}): Promise<MadePdf> {
	const { name, bytes } = await tool.save({ format: "pdf", ...options });
	return { name, bytes, pdf: await pdfSummary(bytes) };
}

/** Prints as the Print dialog's Print does (file.print): the PDF that went to the printer. */
export async function printed(tool: Press, settings: PressPdfSettings = {}): Promise<MadePdf> {
	const { name, bytes, pages } = (await tool.run("file.print", { ...settings })) as PressPrinted;
	const pdf = await pdfSummary(bytes);
	expect(pages, "the sheets file.print resolves with").toBe(pdf.pages.length);
	return { name, bytes, pdf };
}

const squash = (text: string) => text.replace(/\s+/g, "");

/** Whether a page's text holds `text`, white space aside: where lines break and how words are placed is left open. */
export function holds(page: PdfPageSummary | undefined, text: string): boolean {
	return squash(page?.text ?? "").includes(squash(text));
}

/** Expects one page for each entry of `pages`, holding every text the entry lists. */
export function expectPages(pdf: PdfSummary, pages: readonly (readonly string[])[]): void {
	expect(pdf.pages, "the pages").toHaveLength(pages.length);
	for (const [index, texts] of pages.entries()) {
		for (const text of texts) {
			expect(holds(pdf.pages[index], text), `page ${index + 1} holds ${text}`).toBe(true);
		}
	}
}

/** Expects none of `texts` on any page. */
export function expectMissing(pdf: PdfSummary, texts: readonly string[]): void {
	for (const text of texts) {
		expect(
			pdf.pages.some((page) => holds(page, text)),
			`a page holds ${text}`,
		).toBe(false);
	}
}

/** Expects every page to show as `width` x `height` points, its rotation counted. */
export function expectSizes(pdf: PdfSummary, [width, height]: readonly [number, number]): void {
	for (const [index, page] of pdf.pages.entries()) {
		const turned = page.rotation % 180 !== 0;
		const [across, down] = turned ? [page.height, page.width] : [page.width, page.height];
		expectNear(across, width, TOLERANCE.length, `page ${index + 1}'s width`);
		expectNear(down, height, TOLERANCE.length, `page ${index + 1}'s height`);
	}
}

/** The titles of a made book's chapters, one for each page. */
export function chapterTitles(book: MadeChapters): string[] {
	return Array.from({ length: book.count }, (_, index) => book.paragraph(4 * index + 1).text);
}

// Printing and Export to PDF take the same settings and give the same pages, so their criteria on
// the range, the selection and the markup share these checks.

type PdfMaker = (tool: Press, settings: PressPdfSettings) => Promise<MadePdf>;

/** Current Page, some pages, then pages the document lacks, which is a problem. */
export async function expectRanges(values: Random, make: PdfMaker): Promise<void> {
	const book = makeChapters(values, values.int(5, 7));
	const titles = chapterTitles(book);
	const title = (page: number) => [titles[page - 1] ?? ""];
	const [current, from] = [values.int(2, book.count), values.int(3, book.count - 1)];
	const [alone, to] = [values.int(1, from - 1), values.int(from + 1, book.count)];
	const past = String(book.count + values.int(1, 9));
	const tool = await openFile(book.file);
	await place(tool, 4 * current - 3);
	const one = await make(tool, { range: "current" });
	expectPages(one.pdf, [title(current)]);
	const some = await make(tool, { range: "pages", pages: `${alone}, ${from}-${to}` });
	const run = Array.from({ length: to - from + 1 }, (_, index) => title(from + index));
	expectPages(some.pdf, [title(alone), ...run]);
	const problem = await problemAfter(tool, () => make(tool, { range: "pages", pages: past }));
	expect(problem).toBe(`Type page numbers from 1 to ${book.count}, such as 1, 3 or 5-12.`);
}

/** The selected paragraph alone, which stays selected. */
export async function expectSelectionAlone(values: Random, make: PdfMaker): Promise<void> {
	const report = makeDocument(values);
	const text = (number: number) => report.paragraph(number).text;
	const range = { paragraph: 10, start: 0, end: text(10).length };
	const tool = await openFile(report.file);
	await select(tool, range);
	const { pdf } = await make(tool, { range: "selection" });
	expectPages(pdf, [[text(10)]]);
	expectMissing(pdf, [text(1), text(11)]);
	expectSelected(tool, range);
}

/** Tracked changes and comments shown at first, and the text as if every change were accepted with markup off. */
export async function expectMarkup(values: Random, make: PdfMaker): Promise<void> {
	const review = makeReview(values);
	const tool = await openFile(review.file);
	const shown = await make(tool, {});
	for (const text of [review.deleted, review.comment]) {
		expect(
			shown.pdf.pages.some((page) => holds(page, text)),
			`a page holds ${text}`,
		).toBe(true);
	}
	const { pdf } = await make(tool, { markup: false });
	expectPages(pdf, [[review.accepted]]);
	expectMissing(pdf, [review.deleted, review.comment]);
}

/** A PDF's objects as text: the file, then the objects of each object stream. */
function pdfObjects(bytes: Uint8Array): string {
	const source = Buffer.from(bytes).toString("latin1");
	const streams = source.matchAll(
		/\/Type\s*\/ObjStm\b[\s\S]*?(?<![A-Za-z])stream\r?\n([\s\S]*?)endstream/g,
	);
	const inflated = [...streams].map(([, data = ""]) => {
		try {
			return inflateSync(Buffer.from(data, "latin1")).toString("latin1");
		} catch {
			// One that is not deflated is text already.
			return data;
		}
	});
	return [source, ...inflated].join("\n");
}

/** The web addresses a PDF's link annotations open. */
export function pdfLinks(bytes: Uint8Array): string[] {
	const written = pdfObjects(bytes).matchAll(
		/\/URI\s*(?:\(((?:\\[\s\S]|[^\\()])*)\)|<([0-9A-Fa-f\s]*)>)/g,
	);
	return [...written].map(([, literal, hex = ""]) =>
		literal === undefined
			? Buffer.from(squash(hex), "hex").toString("latin1")
			: literal.replace(/\\([\s\S])/g, "$1"),
	);
}

// Web pages

const plain = (html: string) =>
	html
		.replace(/<[^>]*>/g, "")
		.replace(/&nbsp;|&#160;|\s+/g, " ")
		.trim();

/** What stands inside each element named `name` of a web page, for one that holds none of its own kind. */
export function htmlInside(html: string, name: string): string[] {
	const elements = html.matchAll(
		new RegExp(`<(?:${name})(?=[\\s>])[^>]*>([\\s\\S]*?)</(?:${name})>`, "gi"),
	);
	return [...elements].map(([, inside = ""]) => inside);
}

/** The text of each element named `name`. */
export function htmlTexts(html: string, name: string): string[] {
	return htmlInside(html, name).map(plain);
}

// Seeded documents

/** A document made for the run, shaped like extra.docx. */
export interface MadeExtra {
	readonly file: HeadlessFile;
	/** Paragraph 1's text with the hidden words, and what is left without them. */
	readonly text: string;
	readonly visible: string;
	/** The words formatted as hidden text, each a stretch of its own. */
	readonly hidden: readonly string[];
	/** The author of the document and of each comment. */
	readonly author: string;
	readonly title: string;
	readonly header: string;
	readonly bookmark: string;
	readonly customXml: string;
	/** The words the comments are on, in order. */
	readonly commented: readonly string[];
}

/**
 * A document shaped like extra.docx: seven visible words, the first bookmarked, one to three of
 * them commented on, and one or two hidden words, with a header, an author, a title and a custom
 * XML part.
 */
export function makeExtra(values: Random): MadeExtra {
	const names = madeWords(values, 20);
	const [author = "", title = "", header = "", bookmark = "", data = "", file = ""] = names;
	const [first = "", ...others] = names.slice(6, 13);
	const words = [first, ...others.map((each) => each.toLowerCase())];
	const secrets = names.slice(13, 15).map((each) => each.toLowerCase());
	const notes = names.slice(15);
	// The hidden words stand before the last word and, when there are two, after the second.
	const hidden = values.int(1, 2) === 1 ? secrets.slice(0, 1) : secrets;
	const commented = words.slice(2, 2 + values.int(1, 3));
	const inlines = words.flatMap((text, index): InlineSpec[] => {
		const comment = commented.indexOf(text) + 1;
		const run = {
			text,
			...(comment > 0 ? { comment } : {}),
			...(index === 0 ? { bookmark } : {}),
		};
		const secret =
			index === 5 ? hidden.at(-1) : index === 1 && hidden.length > 1 ? hidden[0] : null;
		const after = secret ? [" ", { text: secret, hidden: true }, " "] : [index === 6 ? "." : " "];
		return [run, ...after];
	});
	const textOf = (each: InlineSpec) =>
		typeof each === "string" ? each : "text" in each ? each.text : "";
	const visible = inlines.filter((each) => typeof each === "string" || !("hidden" in each));
	const customXml = `<data>${data.toLowerCase()}</data>`;
	const comments = commented.map((_, index) => ({ author, text: `${notes[index]} this` }));
	const blocks = [{ text: inlines }];
	return {
		file: {
			name: `${file.toLowerCase()}.docx`,
			bytes: writeDocx({ blocks, page: { header }, comments, author, title, customXml }),
		},
		text: inlines.map(textOf).join(""),
		visible: visible.map(textOf).join(""),
		...{ hidden, author, title, header, bookmark, customXml, commented },
	};
}

/** A document made for the run, shaped like review.docx. */
export interface MadeReview {
	readonly file: HeadlessFile;
	/** Paragraph 1 as it reads with every change accepted. */
	readonly accepted: string;
	/** The word whose deletion is tracked, and the one made bold. */
	readonly deleted: string;
	readonly bold: string;
	/** The text of the open comment. */
	readonly comment: string;
}

/** review.docx with other words: an insertion, a bold word and a deletion tracked, an open comment, and a resolved one with a reply. */
export function makeReview(values: Random): MadeReview {
	const [file = "", one = "", other = "", note = "", first = "", ...rest] = madeWords(values, 16);
	const [inserted = "", second = "", third = "", bold = "", fourth = "", deleted = "", last = ""] =
		rest.map((each) => each.toLowerCase());
	const comment = `${note} this word`;
	const text: InlineSpec[] = [
		`${first} `,
		{ text: `${inserted} `, inserted: one },
		`${second} `,
		{ text: third, comment: 1 },
		" ",
		{ text: bold, bold: true, formatted: other },
		` ${fourth} `,
		{ text: `${deleted} `, deleted: one },
		{ text: last, comment: 2 },
		".",
	];
	const comments = [
		{ author: one, text: comment },
		{
			...{ author: other, text: "Which one?", resolved: true },
			replies: [{ author: one, text: "Ours" }],
		},
	];
	return {
		file: {
			name: `${file.toLowerCase()}.docx`,
			bytes: writeDocx({ blocks: [{ text }], comments }),
		},
		accepted: `${[first, inserted, second, third, bold, fourth, last].join(" ")}.`,
		...{ deleted, bold, comment },
	};
}
