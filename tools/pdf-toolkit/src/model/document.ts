import { degrees, PDFDocument, type PDFPage } from "pdf-lib";
import { createSignal } from "solid-js";
import { rangeIds } from "./range-ids.ts";

/** One page of the open document: where it came from and its shape. */
export interface PageItem {
	id: string;
	file: string;
	/** The page's number in the file it came from, starting at 1. */
	number: number;
	width: number;
	height: number;
	rotation: number;
	/** Whether the page is a duplicate of another page. */
	copy?: boolean;
	/** Which inserted blank page this is, counting from 1; absent for pages from a file. */
	blank?: number;
}

/** How a click on a page changes the selection. */
export type SelectMode = "single" | "range" | "toggle";

/** A change Save PDF makes to the finished document, after its pages are in place. */
export type SaveStep = (output: PDFDocument) => Promise<void>;

const sources = new Map<string, PDFDocument>();
const saveSteps = new Map<string, SaveStep>();
let nextId = 0;

const [documentName, setDocumentName] = createSignal<string | null>(null);
const [pages, setPages] = createSignal<PageItem[]>([]);
const [selection, setSelection] = createSignal<ReadonlySet<string>>(new Set());
const [problem, setProblem] = createSignal<string | null>(null);
let anchor: string | null = null;
const documentListeners: (() => void)[] = [];
let pagesListener: ((before: PageItem[]) => void) | null = null;
let loadListener: ((name: string, pdf: PDFDocument, added: PageItem[]) => void) | null = null;

export { documentName, pages, problem, selection, setProblem };

/** Calls `listener` each time a document is opened. */
export function onDocumentOpen(listener: () => void): void {
	documentListeners.push(listener);
}

/** Calls `listener` with the old pages before each change to the pages of the open document. */
export function onPagesChange(listener: (before: PageItem[]) => void): void {
	pagesListener = listener;
}

/** Calls `listener` with each PDF read to join the open document, and its pages. */
export function onPagesLoad(listener: NonNullable<typeof loadListener>): void {
	loadListener = listener;
}

function changePages(next: PageItem[]): void {
	pagesListener?.(pages());
	setPages(next);
}

/** Puts back an earlier page list, without counting it as a change, and selects no page. */
export function restorePages(list: PageItem[]): void {
	anchor = null;
	setSelection(new Set<string>());
	setPages(list);
}

function pageItems(file: string, pdf: PDFDocument): PageItem[] {
	return pdf.getPages().map((page, index) => ({
		id: `${file}#${nextId++}`,
		file,
		number: index + 1,
		...page.getSize(),
		rotation: page.getRotation().angle,
	}));
}

/** Reads `data` as a PDF named `name` so its pages can join the open document, and returns
 * them. Throws when the data is not a PDF. */
export async function loadPages(name: string, data: ArrayBuffer | Uint8Array): Promise<PageItem[]> {
	const pdf = await PDFDocument.load(data);
	sources.set(name, pdf);
	const added = pageItems(name, pdf);
	loadListener?.(name, pdf, added);
	return added;
}

/** Makes `list` the pages of a new document named `name`, with no change to save yet. */
function startDocument(name: string | null, list: PageItem[]): void {
	saveSteps.clear();
	restorePages(list);
	setDocumentName(name);
	for (const listener of documentListeners) listener();
}

/** Reads `data` as a PDF and makes it the open document. Throws, leaving the document as it
 * was, when the data is not a PDF. */
export async function openDocument(name: string, data: ArrayBuffer | Uint8Array): Promise<void> {
	const pdf = await PDFDocument.load(data);
	sources.clear();
	sources.set(name, pdf);
	startDocument(name, pageItems(name, pdf));
}

/** Closes the open document, leaving the workspace empty and showing no problem. */
export function closeDocument(): void {
	sources.clear();
	startDocument(null, []);
	setProblem(null);
}

/** The PDF the open document was read from, or undefined with no document open. */
export function openedPdf(): PDFDocument | undefined {
	const name = documentName();
	return name === null ? undefined : sources.get(name);
}

/** Selects pages after a click on page `id`. */
export function selectPage(id: string, mode: SelectMode): void {
	if (mode === "range") {
		setSelection(new Set(rangeIds(pages(), anchor, id)));
		return;
	}
	anchor = id;
	if (mode === "single") {
		setSelection(new Set([id]));
		return;
	}
	const next = new Set(selection());
	if (next.has(id)) next.delete(id);
	else next.add(id);
	setSelection(next);
}

/** Replaces each selected page with `change(page)`. */
export function updateSelected(change: (page: PageItem) => PageItem): void {
	const chosen = selection();
	changePages(pages().map((page) => (chosen.has(page.id) ? change(page) : page)));
}

/** Removes the selected pages from the document. */
export function removeSelected(): void {
	const chosen = selection();
	changePages(pages().filter((page) => !chosen.has(page.id)));
	setSelection(new Set<string>());
}

/** Replaces the page order with the result of `change`. */
export function arrangePages(change: (current: PageItem[]) => PageItem[]): void {
	changePages(change(pages()));
}

/** Adds the pages of the PDF in `data` after the last page, or opens it when no document is
 * open. Throws, leaving the document as it was, when the data is not a PDF. */
export async function appendDocument(name: string, data: ArrayBuffer | Uint8Array): Promise<void> {
	if (documentName() === null) {
		await openDocument(name, data);
		return;
	}
	const added = await loadPages(name, data);
	arrangePages((current) => [...current, ...added]);
}

/** The page clicked last if it is still selected, otherwise the last selected page in document
 * order. */
export function lastSelected(): PageItem | undefined {
	const chosen = selection();
	const list = pages().filter((page) => chosen.has(page.id));
	return list.find((page) => page.id === anchor) ?? list.at(-1);
}

export function selectAll(): void {
	setSelection(new Set(pages().map((page) => page.id)));
}

/** Makes Save PDF run `step` once on the finished document, replacing any step with the same
 * `key`. Opening another document clears the steps. */
export function addSaveStep(key: string, step: SaveStep): void {
	saveSteps.set(key, step);
}

async function outputPage(output: PDFDocument, page: PageItem): Promise<PDFPage | undefined> {
	if (page.blank !== undefined) return output.addPage([page.width, page.height]);
	const source = sources.get(page.file);
	if (source === undefined) return undefined;
	const [copy] = await output.copyPages(source, [page.number - 1]);
	return copy === undefined ? undefined : output.addPage(copy);
}

/** Writes `list`, by default every page of the document, with every change, as a new PDF. */
export async function buildPdf(list: PageItem[] = pages()): Promise<Uint8Array> {
	const output = await PDFDocument.create();
	for (const page of list) {
		const copy = await outputPage(output, page);
		copy?.setRotation(degrees(page.rotation));
	}
	for (const step of saveSteps.values()) await step(output);
	return output.save();
}
