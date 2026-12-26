import { expect, test } from "vitest";
import {
	emptyToolkit,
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

test("pdf.workspace.open", async () => {
	const document = makeDocument(random("pdf.workspace.open"));
	const tool = await emptyToolkit();
	await tool.open([document.file]);
	expect(pageNames(tool)).toEqual(tilesOf(document, ...numbers(document.pages)));
	expect(tool.state().selected).toEqual([]);
	expect(tool.state().name).toBe(document.file.name);
});

test("pdf.workspace.start", async () => {
	const document = makeDocument(random("pdf.workspace.start"), { pages: 1 });
	const tool = await emptyToolkit();
	await tool.open([document.file]);
	expect(pageNames(tool)).toEqual(tilesOf(document, 1));
	expect(tool.state().name).toBe(document.file.name);
});

test("pdf.workspace.save", async () => {
	const document = makeDocument(random("pdf.workspace.save"));
	const tool = await openDocument(document);
	expect(texts(await savePdf(tool))).toEqual(linesOf(document, ...numbers(document.pages)));
});

test("pdf.workspace.select", async () => {
	const values = random("pdf.workspace.select");
	const document = makeDocument(values, { pages: values.int(4, 6) });
	const first = values.int(1, document.pages - 2);
	const last = values.int(first + 2, document.pages);
	const toggled = values.int(first + 1, last - 1);
	const tool = await openDocument(document);
	await tool.run("pages.select", { position: first });
	await tool.run("pages.select", { position: last, mode: "range" });
	await tool.run("pages.select", { position: toggled, mode: "toggle" });
	const range = numbers(document.pages).filter((page) => page >= first && page <= last);
	expect(tool.state().selected).toEqual(range.filter((page) => page !== toggled));
	await tool.run("pages.select", { position: last });
	await tool.run("pages.select", { position: first, mode: "range" });
	expect(tool.state().selected).toEqual(range);
});

test("pdf.workspace.select-all", async () => {
	const values = random("pdf.workspace.select-all");
	const document = makeDocument(values);
	const tool = await openDocument(document);
	await tool.run("pages.select", { position: values.int(1, document.pages) });
	await tool.run("pages.select-all");
	expect(tool.state().selected).toEqual(numbers(document.pages));
});

test("pdf.workspace.invalid", async () => {
	const values = random("pdf.workspace.invalid");
	const document = makeDocument(values);
	const notes = {
		name: `${word(values, [document.word]).toLowerCase()}.txt`,
		bytes: new TextEncoder().encode(`${word(values)} ${word(values)}, not a PDF.\n`),
	};
	const tool = await openDocument(document);
	const problem = await problemAfter(tool, () => tool.open([notes]));
	expect(problem).toContain(notes.name);
	expect(pageNames(tool)).toEqual(tilesOf(document, ...numbers(document.pages)));
	expect(tool.state().name).toBe(document.file.name);
});
