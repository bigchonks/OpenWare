import { createSignal } from "solid-js";

/** One page of the open document. */
export interface DocumentPage {
	/** Unique in the document, and the same while the page moves. */
	key: string;
	/** The page's accessible name, such as alpha.pdf page 2. */
	label: string;
	/** The file the page comes from, a key of `sources()`; empty for a page made in the tool. */
	source: string;
	/** The page's index in its file. */
	index: number;
	width: number;
	height: number;
	/** Degrees the user turned the page clockwise, a multiple of 90. */
	rotation: number;
}

const [name, setName] = createSignal("");
const [pages, setPages] = createSignal<readonly DocumentPage[]>([]);
const [sources, setSources] = createSignal<ReadonlyMap<string, Uint8Array>>(new Map());
let made = 0;

export { name as documentName, pages, sources };

/** A new key, for a page or a source file. */
export function newKey(prefix: string): string {
	made += 1;
	return `${prefix}${made}`;
}

/** Replaces the open document with `first`. Its source files are added with `addSources`. */
export function openDocument(documentName: string, first: readonly DocumentPage[]): void {
	setName(documentName);
	setSources(new Map());
	setPages(first);
}

/** Adds files that pages can come from, keyed as in `DocumentPage.source`. */
export function addSources(files: ReadonlyMap<string, Uint8Array>): void {
	setSources(new Map([...sources(), ...files]));
}

/** Changes the pages of the open document. */
export function changePages(next: readonly DocumentPage[]): void {
	setPages(next);
}
