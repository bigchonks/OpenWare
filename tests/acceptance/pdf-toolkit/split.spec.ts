import { expect, test } from "@openware/e2e";
import { pdfSummary, zipEntries } from "@openware/e2e/documents";
import {
	alpha,
	alphaTiles,
	choose,
	downloadAfter,
	expectPages,
	openPdf,
	selectPages,
	texts,
} from "./support.ts";

test("pdf.split.extract", async ({ page }) => {
	const tool = await openPdf(page);
	await selectPages(tool, alphaTiles(1, 3));
	const bytes = await downloadAfter(page, () => choose(tool, "File", "Extract selected pages"));
	expect(texts(await pdfSummary(bytes))).toEqual(alpha(1, 3));
	await expectPages(tool, alphaTiles(1, 2, 3));
});

test("pdf.split.every-page", async ({ page }) => {
	const tool = await openPdf(page);
	const zip = await downloadAfter(page, () => choose(tool, "File", "Split into single pages"));
	const entries = zipEntries(zip).sort((a, b) => a.name.localeCompare(b.name));
	expect(entries.map((entry) => entry.name)).toEqual(["alpha-1.pdf", "alpha-2.pdf", "alpha-3.pdf"]);
	for (const [index, entry] of entries.entries()) {
		expect(texts(await pdfSummary(entry.bytes)), entry.name).toEqual(alpha(index + 1));
	}
});
