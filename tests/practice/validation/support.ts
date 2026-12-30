import { deflateSync } from "node:zlib";
import { type PdfPageSummary, type PdfSummary, pdfSummary } from "@openware/e2e/documents";
import type {
	HeadlessFile,
	HeadlessSession,
	PdfState,
} from "../../../packages/tool-sdk/src/headless/index.ts";
import type { Random } from "../../harness/seed.ts";
import { opened, session } from "../../harness/validation.ts";

export type Pdf = HeadlessSession<PdfState>;

export { random } from "../../harness/seed.ts";

/** The PDF toolkit with no document open. */
export function emptyToolkit(): Promise<Pdf> {
	return session<PdfState>();
}

/** The PDF toolkit with `name` open, alpha.pdf unless another is named. */
export function openPdf(name = "alpha.pdf"): Promise<Pdf> {
	return opened<PdfState>(name);
}

// Documents made for the run. Each test draws its own from the run's seed (tests/harness/seed.ts):
// a word for its name and its pages' text, its page count, sizes, title and author, made as the
// fixtures are made, so a tool cannot know them in advance.

/** A PDF made for the run, as alpha.pdf is made: one line of text and one bookmark per page. */
export interface Document {
	file: HeadlessFile;
	/** The word the document is named after, such as Kovami: its pages show Kovami page 1 and so on. */
	word: string;
	pages: number;
	/** Each page's width and height in points. */
	sizes: [number, number][];
	title: string;
	author: string;
	/** Each page's bookmark, in page order, such as Kovami 1. */
	bookmarks: string[];
}

const CONSONANTS = "bdfgklmnprstvz";
const VOWELS = "aeiou";

/** A made-up word of three syllables, such as Kovami, unlike the other words of `taken`. */
export function word(values: Random, taken: readonly string[] = []): string {
	for (;;) {
		let made = "";
		for (let i = 0; i < 3; i++) made += values.pick([...CONSONANTS]) + values.pick([...VOWELS]);
		const found = made[0]?.toUpperCase() + made.slice(1);
		if (!taken.some((other) => other.toLowerCase() === found.toLowerCase())) return found;
	}
}

/** Escapes a string for a PDF literal string. */
function literal(text: string): string {
	return `(${text.replace(/[\\()]/g, (character) => `\\${character}`)})`;
}

/** A PDF of `objects`, numbered from 1, with the catalog first and the document's info second. */
function pdfFile(objects: string[]): Uint8Array {
	let text = "%PDF-1.4\n";
	const offsets = objects.map((body, index) => {
		const offset = text.length;
		text += `${index + 1} 0 obj\n${body}\nendobj\n`;
		return offset;
	});
	const xref = text.length;
	text += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
	for (const offset of offsets) text += `${String(offset).padStart(10, "0")} 00000 n \n`;
	text += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 2 0 R >>\n`;
	text += `startxref\n${xref}\n%%EOF\n`;
	return new TextEncoder().encode(text);
}

/** The objects of a document's pages: for page i, its page at 5 + 3i, its content after it and its bookmark after that. */
function pageObjects(document: Omit<Document, "file">, indent: number): string[] {
	const objects: string[] = [];
	const count = document.pages;
	for (let index = 0; index < count; index++) {
		const [width, height] = document.sizes[index] ?? [612, 792];
		const page = 5 + 3 * index;
		const content = `BT /F1 36 Tf ${indent} ${height - 112} Td ${literal(`${document.word} page ${index + 1}`)} Tj ET`;
		const links = [
			index > 0 ? `/Prev ${page - 1} 0 R` : "",
			index < count - 1 ? `/Next ${page + 5} 0 R` : "",
		].join(" ");
		objects.push(
			`<< /Type /Page /Parent 3 0 R /MediaBox [0 0 ${width} ${height}] /Contents ${page + 1} 0 R /Resources << /Font << /F1 4 0 R >> >> >>`,
			`<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
			`<< /Title ${literal(document.bookmarks[index] ?? "")} /Parent ${5 + 3 * count} 0 R /A << /S /GoTo /D [${page} 0 R /Fit] >> ${links} >>`,
		);
	}
	return [
		...objects,
		`<< /Type /Outlines /First 7 0 R /Last ${4 + 3 * count} 0 R /Count ${count} >>`,
	];
}

/**
 * A document drawn from `values`: `pages` pages (by default three to six), each a portrait page of
 * its own size unless `size` gives every page one, with the title and author drawn too. Its word
 * is unlike those of `taken`. Each page's line starts `indent` points from the left edge.
 */
export function makeDocument(
	values: Random,
	options: {
		pages?: number;
		taken?: readonly string[];
		size?: [number, number];
		indent?: number;
	} = {},
): Document {
	const made = word(values, options.taken);
	const pages = options.pages ?? values.int(3, 6);
	const sizes = Array.from({ length: pages }, (): [number, number] => {
		const width = values.int(420, 640);
		return options.size ?? [width, width + values.int(140, 360)];
	});
	const document = {
		word: made,
		pages,
		sizes,
		title: `${made} ${word(values)}`,
		author: `${word(values)} ${word(values)}`,
		bookmarks: Array.from({ length: pages }, (_, index) => `${made} ${index + 1}`),
	};
	const name = `${made.toLowerCase()}.pdf`;
	const objects = [
		`<< /Type /Catalog /Pages 3 0 R /Outlines ${5 + 3 * pages} 0 R >>`,
		`<< /Title ${literal(document.title)} /Author ${literal(document.author)} /Producer (Openware validation) >>`,
		`<< /Type /Pages /Count ${pages} /Kids [${sizes.map((_, index) => `${5 + 3 * index} 0 R`).join(" ")}] >>`,
		"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
		...pageObjects(document, options.indent ?? 72),
	];
	return { ...document, file: { name, bytes: pdfFile(objects) } };
}

/** The document's file name without .pdf, as single-page files are named after it. */
export function stem(document: Document): string {
	return document.file.name.replace(/\.pdf$/, "");
}

/** The names of the document's pages in the Pages list, in the order given, such as kovami.pdf page 2. */
export function tilesOf(document: Document, ...numbers: number[]): string[] {
	return numbers.map((number) => `${document.file.name} page ${number}`);
}

/** The text on each of the document's pages, in the order given, such as Kovami page 2. */
export function linesOf(document: Document, ...numbers: number[]): string[] {
	return numbers.map((number) => `${document.word} page ${number}`);
}

/** The numbers 1 to `count`. */
export function numbers(count: number): number[] {
	return Array.from({ length: count }, (_, index) => index + 1);
}

/** The PDF toolkit with `document` open. */
export async function openDocument(document: Document): Promise<Pdf> {
	const tool = await session<PdfState>();
	await tool.open([document.file]);
	return tool;
}

/** A CRC-32 of `bytes`, as a PNG chunk ends with. */
function crc32(bytes: Uint8Array): number {
	let crc = 0xffffffff;
	for (const byte of bytes) {
		crc ^= byte;
		for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
	}
	return (crc ^ 0xffffffff) >>> 0;
}

/** A PNG image of one colour, `width` by `height` pixels. */
export function pngImage(
	name: string,
	[width, height]: [number, number],
	values: Random,
): HeadlessFile {
	const chunk = (kind: string, data: Uint8Array): Uint8Array => {
		const body = new Uint8Array([...new TextEncoder().encode(kind), ...data]);
		const out = new Uint8Array(body.length + 8);
		const view = new DataView(out.buffer);
		view.setUint32(0, data.length);
		out.set(body, 4);
		view.setUint32(body.length + 4, crc32(body));
		return out;
	};
	const header = new Uint8Array(13);
	const view = new DataView(header.buffer);
	view.setUint32(0, width);
	view.setUint32(4, height);
	header.set([8, 2, 0, 0, 0], 8);
	const colour = [values.int(0, 255), values.int(0, 255), values.int(0, 255)];
	const row = [0, ...Array.from({ length: width }, () => colour).flat()];
	const pixels = new Uint8Array(Array.from({ length: height }, () => row).flat());
	const signature = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
	const parts = [
		signature,
		chunk("IHDR", header),
		chunk("IDAT", deflateSync(pixels)),
		chunk("IEND", new Uint8Array()),
	];
	return { name, bytes: new Uint8Array(parts.flatMap((part) => [...part])) };
}

/** A mid-grey JPEG image, `width` by `height` pixels: every block is the same, so it is all zeros. */
export function jpegImage(name: string, [width, height]: [number, number]): HeadlessFile {
	const segment = (marker: number, ...data: number[]) => {
		const length = data.length + 2;
		return [0xff, marker, length >> 8, length & 255, ...data];
	};
	// A Huffman table with one code, 0, for the one symbol 0.
	const table = (id: number) => segment(0xc4, id, 1, ...new Array(15).fill(0), 0);
	const blocks = Math.ceil(width / 8) * Math.ceil(height / 8);
	const scan = new Array(Math.ceil(blocks / 4)).fill(0);
	if (blocks % 4 > 0) scan[scan.length - 1] = 0xff >> (2 * (blocks % 4));
	const bytes = [
		...[0xff, 0xd8],
		...segment(0xe0, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0),
		...segment(0xdb, 0, ...new Array(64).fill(1)),
		...segment(0xc0, 8, height >> 8, height & 255, width >> 8, width & 255, 1, 1, 0x11, 0),
		...table(0x00),
		...table(0x10),
		...segment(0xda, 1, 1, 0, 0, 63, 0),
		...scan,
		...[0xff, 0xd9],
	];
	return { name, bytes: new Uint8Array(bytes) };
}

/** The texts of a PDF that start beside their page, where nobody sees them, such as "page 2 at 640, 700". */
export function textOffPage(document: PdfSummary): string[] {
	return document.pages.flatMap(({ width, height, textStarts }, index) =>
		textStarts
			.filter(([x, y]) => x < 0 || x > width || y < 0 || y > height)
			.map((start) => `page ${index + 1} at ${start.map(Math.round).join(", ")}`),
	);
}

/** The names of the pages, in order, as the Pages list shows them. */
export function pageNames(tool: Pdf): string[] {
	return tool.state().pages.map((page) => page.name);
}

/** Selects the page at the first position, then adds each other one, as Control and a click does. */
export async function selectPages(tool: Pdf, ...positions: number[]): Promise<void> {
	const [first, ...others] = positions;
	if (first === undefined) return;
	await tool.run("pages.select", { position: first });
	for (const position of others) await tool.run("pages.select", { position, mode: "toggle" });
}

/** A command's result, which should be a file. */
export function asFile(result: unknown): HeadlessFile {
	const file = result as Partial<HeadlessFile> | null;
	if (typeof file?.name !== "string" || !(file.bytes instanceof Uint8Array)) {
		throw new Error("The command did not resolve with a file (a name and bytes)");
	}
	return { name: file.name, bytes: file.bytes };
}

/** Runs a command that makes a file and returns that file. */
export async function runForFile(
	tool: Pdf,
	command: string,
	args?: Record<string, unknown>,
): Promise<HeadlessFile> {
	return asFile(await tool.run(command, args));
}

/** Saves the document as Save PDF does and reads the saved PDF. */
export async function savePdf(tool: Pdf): Promise<PdfSummary> {
	return pdfSummary((await tool.save()).bytes);
}

export function texts(summary: PdfSummary): string[] {
	return summary.pages.map((page) => page.text);
}

/** Bookmarks without their children: each one's title and page. */
export function outline(summary: PdfSummary): { title: string; page: number | null }[] {
	return summary.bookmarks.map(({ title, page }) => ({ title, page }));
}

/** The page's width and height as it shows, counting its rotation. */
export function shownSize(page: PdfPageSummary): { width: number; height: number } {
	const { width, height, rotation } = page;
	return rotation % 180 === 0 ? { width, height } : { width: height, height: width };
}

/** Runs `action`, which meets a problem, and returns the problem an alert then shows. */
export async function problemAfter(tool: Pdf, action: () => Promise<unknown>): Promise<string> {
	await action().catch(() => undefined);
	return tool.state().problem ?? "";
}
