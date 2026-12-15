import { pdfSummary, zipEntries } from "@openware/e2e/documents";
import { expect, test } from "vitest";
import {
	linesOf,
	makeDocument,
	numbers,
	openDocument,
	pageNames,
	random,
	runForFile,
	selectPages,
	stem,
	texts,
	tilesOf,
} from "./support.ts";

test("pdf.split.extract", async () => {
	const values = random("pdf.split.extract");
	const document = makeDocument(values);
	const chosen = values
		.shuffle(numbers(document.pages))
		.slice(0, values.int(1, document.pages - 1))
		.sort((a, b) => a - b);
	const tool = await openDocument(document);
	await selectPages(tool, ...chosen);
	const extracted = await runForFile(tool, "file.extract");
	expect(texts(await pdfSummary(extracted.bytes))).toEqual(linesOf(document, ...chosen));
	expect(pageNames(tool)).toEqual(tilesOf(document, ...numbers(document.pages)));
});

test("pdf.split.every-page", async () => {
	const document = makeDocument(random("pdf.split.every-page"));
	const tool = await openDocument(document);
	const zip = await runForFile(tool, "file.split");
	const entries = zipEntries(zip.bytes).sort((a, b) => a.name.localeCompare(b.name));
	expect(entries.map((entry) => entry.name)).toEqual(
		numbers(document.pages).map((page) => `${stem(document)}-${page}.pdf`),
	);
	for (const [index, entry] of entries.entries()) {
		expect(texts(await pdfSummary(entry.bytes)), entry.name).toEqual(linesOf(document, index + 1));
	}
});
