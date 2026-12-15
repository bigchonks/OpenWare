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

test("pdf.duplicate.selected", async () => {
	const values = random("pdf.duplicate.selected");
	const document = makeDocument(values);
	const copied = values.int(1, document.pages);
	const tool = await openDocument(document);
	await tool.run("pages.select", { position: copied });
	await tool.run("pages.duplicate");
	const all = numbers(document.pages);
	const [before, after] = [all.slice(0, copied), all.slice(copied)];
	expect(pageNames(tool)).toEqual([
		...tilesOf(document, ...before),
		`${tilesOf(document, copied)[0]} copy`,
		...tilesOf(document, ...after),
	]);
	expect(texts(await savePdf(tool))).toEqual(linesOf(document, ...before, copied, ...after));
});
