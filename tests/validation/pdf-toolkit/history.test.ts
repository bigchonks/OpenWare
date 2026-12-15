import { expect, test } from "vitest";
import {
	type Document,
	linesOf,
	makeDocument,
	numbers,
	openDocument,
	type Pdf,
	pageNames,
	random,
	savePdf,
	texts,
	tilesOf,
} from "./support.ts";

/** A document drawn for `id` open, with one of its pages, also drawn, deleted. */
async function withDeletedPage(
	id: string,
): Promise<{ tool: Pdf; document: Document; deleted: number }> {
	const values = random(id);
	const document = makeDocument(values);
	const deleted = values.int(1, document.pages);
	const tool = await openDocument(document);
	await tool.run("pages.select", { position: deleted });
	await tool.run("pages.delete");
	expect(tool.state().pages).toHaveLength(document.pages - 1);
	return { tool, document, deleted };
}

test("pdf.history.undo", async () => {
	const { tool, document } = await withDeletedPage("pdf.history.undo");
	await tool.run("history.undo");
	expect(pageNames(tool)).toEqual(tilesOf(document, ...numbers(document.pages)));
	expect(texts(await savePdf(tool))).toEqual(linesOf(document, ...numbers(document.pages)));
});

test("pdf.history.redo", async () => {
	const { tool, document, deleted } = await withDeletedPage("pdf.history.redo");
	await tool.run("history.undo");
	await tool.run("history.redo");
	const kept = numbers(document.pages).filter((page) => page !== deleted);
	expect(texts(await savePdf(tool))).toEqual(linesOf(document, ...kept));
});

test("pdf.history.keyboard", async () => {
	const { tool, document } = await withDeletedPage("pdf.history.keyboard");
	await tool.run("history.undo");
	expect(pageNames(tool)).toEqual(tilesOf(document, ...numbers(document.pages)));
});
