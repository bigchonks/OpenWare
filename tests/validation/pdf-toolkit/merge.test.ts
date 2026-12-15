import { expect, test } from "vitest";
import {
	type Document,
	linesOf,
	makeDocument,
	numbers,
	openDocument,
	pageNames,
	problemAfter,
	random,
	savePdf,
	texts,
	tilesOf,
	word,
} from "./support.ts";

/** Documents drawn for `id`, each with another word: the open one first, then `added` more. */
function documents(id: string, added: number): Document[] {
	const values = random(id);
	const made: Document[] = [];
	for (let i = 0; i <= added; i++) {
		const pages = values.int(i === 0 ? 2 : 1, 4);
		made.push(makeDocument(values, { pages, taken: made.map((document) => document.word) }));
	}
	return made;
}

const allTiles = (all: Document[]): string[] =>
	all.flatMap((document) => tilesOf(document, ...numbers(document.pages)));
const allLines = (all: Document[]): string[] =>
	all.flatMap((document) => linesOf(document, ...numbers(document.pages)));

test("pdf.merge.add", async () => {
	const all = documents("pdf.merge.add", 2);
	const [open, ...added] = all as [Document, ...Document[]];
	const tool = await openDocument(open);
	await tool.run("file.add-pdfs", { files: added.map((document) => document.file) });
	expect(pageNames(tool)).toEqual(allTiles(all));
	expect(texts(await savePdf(tool))).toEqual(allLines(all));
});

test("pdf.merge.bookmarks", async () => {
	const [open, added] = documents("pdf.merge.bookmarks", 1) as [Document, Document];
	const tool = await openDocument(open);
	await tool.run("file.add-pdfs", { files: [added.file] });
	const saved = await savePdf(tool);
	const bookmarks = saved.bookmarks.map((file) => ({
		title: file.title,
		children: file.children.map(({ title, page }) => ({ title, page })),
	}));
	const expected = (document: Document, before: number) => ({
		title: document.file.name,
		children: document.bookmarks.map((title, index) => ({ title, page: before + index + 1 })),
	});
	expect(bookmarks).toEqual([expected(open, 0), expected(added, open.pages)]);
});

test("pdf.merge.invalid", async () => {
	const all = documents("pdf.merge.invalid", 1);
	const [open, added] = all as [Document, Document];
	const values = random("pdf.merge.invalid notes");
	const notes = {
		name: `${word(values, [open.word, added.word]).toLowerCase()}.txt`,
		bytes: new TextEncoder().encode(`${word(values)} ${word(values)}, not a PDF.\n`),
	};
	const tool = await openDocument(open);
	const files = [notes, added.file];
	const problem = await problemAfter(tool, () => tool.run("file.add-pdfs", { files }));
	expect(problem).toContain(notes.name);
	expect(pageNames(tool)).toEqual(allTiles(all));
	expect(texts(await savePdf(tool))).toEqual(allLines(all));
});
