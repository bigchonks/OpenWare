import type { PDFDocument } from "pdf-lib";
import { createSignal } from "solid-js";
import { type Commands, pageAction } from "../../model/command.ts";
import {
	addSaveStep,
	documentName,
	onDocumentOpen,
	onPagesLoad,
	openedPdf,
	type PageItem,
	pages,
	selection,
	selectPage,
} from "../../model/document.ts";
import { t } from "../../text.ts";
import { readOutline } from "./logic/read-outline.ts";
import { type OutlineNode, writeOutline } from "./logic/write-outline.ts";

/** A bookmark of the open document, pointing to one of its pages by id, and the file whose
 * bookmarks it belongs to. */
interface Bookmark {
	id: number;
	title: string;
	pageId: string;
	file: string;
}

const [bookmarks, setBookmarks] = createSignal<Bookmark[]>([]);
const [chosen, setChosen] = createSignal<number | null>(null);
const [editing, setEditing] = createSignal<number | null>(null);
let nextId = 0;

/** How long after a tap a second one still makes a double-tap. */
const DOUBLE_TAP_MS = 400;
let scrolling: ReturnType<typeof setTimeout> | undefined;

export { chosen, editing };

/** The bookmarks whose page is still in the document, with that page's number, in page
 * order. */
export function placedBookmarks() {
	const ids = pages().map((page) => page.id);
	return bookmarks()
		.map((bookmark) => ({ ...bookmark, page: ids.indexOf(bookmark.pageId) + 1 }))
		.filter((bookmark) => bookmark.page > 0)
		.sort((first, second) => first.page - second.page);
}

/** The bookmarks to save: as they are when they all come from one file, otherwise one
 * top-level bookmark per file holding that file's bookmarks. */
function outlineNodes(): OutlineNode[] {
	const nodes = placedBookmarks().map(({ title, file, page }) => ({
		title,
		file,
		index: page - 1,
	}));
	const files = [...new Set(nodes.map((node) => node.file))];
	if (files.length < 2) return nodes;
	return files.map((file) => {
		const children = nodes.filter((node) => node.file === file);
		return { title: file, index: children[0]?.index ?? 0, children };
	});
}

async function saveBookmarks(output: PDFDocument): Promise<void> {
	writeOutline(output, outlineNodes());
}

function fileBookmarks(file: string, pdf: PDFDocument, list: PageItem[]): Bookmark[] {
	return readOutline(pdf).flatMap(({ title, index }) => {
		const page = list[index];
		return page ? [{ id: nextId++, title, pageId: page.id, file }] : [];
	});
}

/** Shows the bookmarks of the document that was just opened, and makes Save PDF keep them. */
function loadBookmarks(): void {
	const pdf = openedPdf();
	setBookmarks(pdf ? fileBookmarks(documentName() ?? "", pdf, pages()) : []);
	setChosen(null);
	setEditing(null);
	addSaveStep("bookmarks", saveBookmarks);
}

onDocumentOpen(loadBookmarks);
onPagesLoad((file, pdf, added) =>
	setBookmarks([...bookmarks(), ...fileBookmarks(file, pdf, added)]),
);

function stopScrolling(): void {
	clearTimeout(scrolling);
	scrolling = undefined;
}

/** Whether a tap on bookmark `id` now is the second of a double-tap, for which not every phone
 * sends a double-click. */
export function isSecondTap(id: number): boolean {
	return scrolling !== undefined && chosen() === id;
}

function scrollToPage(id: string): void {
	scrolling = undefined;
	document
		.querySelector(`[data-page-id="${CSS.escape(id)}"]`)
		?.scrollIntoView({ block: "nearest" });
}

/** Scrolls page `id` into view when there is an interface. On a touch screen the bookmarks scroll
 * with the pages, so it waits for a second tap, which renames the bookmark, to find it in place. */
function showPage(id: string): void {
	if (globalThis.document === undefined) return;
	stopScrolling();
	if (globalThis.matchMedia?.("(pointer: coarse)").matches)
		scrolling = setTimeout(() => scrollToPage(id), DOUBLE_TAP_MS);
	else scrollToPage(id);
}

/** Chooses the bookmark at `position` in the Bookmarks list, counting from 1, and selects its
 * page alone, scrolling it into view when there is an interface. */
function goToBookmark(position: unknown): void {
	const bookmark = placedBookmarks()[Number(position) - 1];
	if (bookmark === undefined)
		throw new Error(`There is no bookmark at position ${String(position)}.`);
	setChosen(bookmark.id);
	selectPage(bookmark.pageId, "single");
	showPage(bookmark.pageId);
}

/** Adds a bookmark to the first selected page, after the others on it, and starts naming it. */
function addBookmark(): void {
	const list = pages();
	const page = list.find((item) => selection().has(item.id));
	if (page === undefined) return;
	const id = nextId++;
	const title = t("bookmarks.new", { number: list.indexOf(page) + 1 });
	setBookmarks([...bookmarks(), { id, title, pageId: page.id, file: documentName() ?? "" }]);
	startRename(id);
}

/** Starts renaming bookmark `id`. */
export function startRename(id: number): void {
	stopScrolling();
	setChosen(id);
	setEditing(id);
}

/** Gives the chosen bookmark the title `title`, unless it is blank, and stops naming it. */
function renameBookmark(title: string): void {
	const id = chosen();
	setEditing(null);
	if (title.trim() === "") return;
	setBookmarks(bookmarks().map((item) => (item.id === id ? { ...item, title } : item)));
}

export function cancelRename(): void {
	setEditing(null);
}

/** Deletes the chosen bookmark. */
function deleteBookmark(): void {
	const id = chosen();
	setBookmarks(bookmarks().filter((item) => item.id !== id));
	setChosen(null);
}

/** Whether no bookmark in the Bookmarks list is chosen. */
const noneChosen = () => !placedBookmarks().some((bookmark) => bookmark.id === chosen());

/** Choosing, adding, renaming and deleting bookmarks, as the Bookmarks panel does. */
export const commands: Commands = {
	"bookmarks.go-to": { run: ({ bookmark }) => goToBookmark(bookmark) },
	"bookmarks.add": pageAction(addBookmark),
	"bookmarks.rename": { run: ({ title }) => renameBookmark(String(title)), disabled: noneChosen },
	"bookmarks.delete": { run: deleteBookmark, disabled: noneChosen },
};
