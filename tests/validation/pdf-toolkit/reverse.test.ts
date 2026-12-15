import { expect, test } from "vitest";
import {
	linesOf,
	makeDocument,
	numbers,
	openDocument,
	pageNames,
	random,
	savePdf,
	texts,
	tilesOf,
} from "./support.ts";

test("pdf.reverse.all", async () => {
	const document = makeDocument(random("pdf.reverse.all"));
	const tool = await openDocument(document);
	await tool.run("document.reverse");
	const reversed = numbers(document.pages).reverse();
	expect(pageNames(tool)).toEqual(tilesOf(document, ...reversed));
	expect(texts(await savePdf(tool))).toEqual(linesOf(document, ...reversed));
});
