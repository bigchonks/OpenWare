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

test("pdf.blank.insert", async () => {
	const values = random("pdf.blank.insert");
	const document = makeDocument(values);
	const selected = values.int(1, document.pages);
	const tool = await openDocument(document);
	await tool.run("pages.select", { position: selected });
	await tool.run("pages.insert-blank");
	const all = numbers(document.pages);
	const [before, after] = [all.slice(0, selected), all.slice(selected)];
	expect(pageNames(tool)).toEqual([
		...tilesOf(document, ...before),
		"Blank page 1",
		...tilesOf(document, ...after),
	]);
	const saved = await savePdf(tool);
	expect(texts(saved)).toEqual([
		...linesOf(document, ...before),
		"",
		...linesOf(document, ...after),
	]);
	const blank = saved.pages[selected];
	expect(blank?.marks).toBe(0);
	const [width, height] = document.sizes[selected - 1] ?? [];
	expect([blank?.width, blank?.height]).toEqual([width, height]);

	await tool.run("pages.select", { position: document.pages + 1 });
	await tool.run("pages.insert-blank");
	expect(pageNames(tool).filter((name) => name.startsWith("Blank"))).toEqual([
		"Blank page 1",
		"Blank page 2",
	]);
});
