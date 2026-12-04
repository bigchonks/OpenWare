import { pdfSummary, zipEntries } from "@openware/e2e/documents";
import { expect, test } from "vitest";
import {
	alpha,
	alphaTiles,
	openPdf,
	pageNames,
	runForFile,
	selectPages,
	texts,
} from "./support.ts";

test("pdf.split.extract", async () => {
	const tool = await openPdf();
	await selectPages(tool, 1, 3);
	const extracted = await runForFile(tool, "file.extract");
	expect(texts(await pdfSummary(extracted.bytes))).toEqual(alpha(1, 3));
	expect(pageNames(tool)).toEqual(alphaTiles(1, 2, 3));
});

test("pdf.split.every-page", async () => {
	const tool = await openPdf();
	const zip = await runForFile(tool, "file.split");
	const entries = zipEntries(zip.bytes).sort((a, b) => a.name.localeCompare(b.name));
	expect(entries.map((entry) => entry.name)).toEqual(["alpha-1.pdf", "alpha-2.pdf", "alpha-3.pdf"]);
	for (const [index, entry] of entries.entries()) {
		expect(texts(await pdfSummary(entry.bytes)), entry.name).toEqual(alpha(index + 1));
	}
});
