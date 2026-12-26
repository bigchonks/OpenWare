import { expect, test } from "vitest";
import {
	linesOf,
	makeDocument,
	numbers,
	openDocument,
	pageNames,
	random,
	savePdf,
	selectPages,
	texts,
	tilesOf,
} from "./support.ts";

test("pdf.delete.selected", async () => {
	const values = random("pdf.delete.selected");
	const document = makeDocument(values);
	const deleted = values.int(1, document.pages);
	const tool = await openDocument(document);
	await tool.run("pages.select", { position: deleted });
	await tool.run("pages.delete");
	const kept = numbers(document.pages).filter((page) => page !== deleted);
	expect(pageNames(tool)).toEqual(tilesOf(document, ...kept));
	// A tool may select another page now; the page actions are disabled only when it selects none.
	const { selected, disabled } = tool.state();
	expect(disabled.includes("pages.delete")).toBe(selected.length === 0);
	expect(texts(await savePdf(tool))).toEqual(linesOf(document, ...kept));
});

test("pdf.delete.keyboard", async () => {
	const values = random("pdf.delete.keyboard");
	const document = makeDocument(values);
	const deleted = values.shuffle(numbers(document.pages)).slice(0, document.pages - 1);
	const tool = await openDocument(document);
	await selectPages(tool, ...deleted.sort((a, b) => a - b));
	await tool.run("pages.delete");
	const kept = numbers(document.pages).filter((page) => !deleted.includes(page));
	expect(texts(await savePdf(tool))).toEqual(linesOf(document, ...kept));
});
