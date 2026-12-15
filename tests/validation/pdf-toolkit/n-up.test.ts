import { pdfSummary } from "@openware/e2e/documents";
import { expect, test } from "vitest";
import {
	linesOf,
	makeDocument,
	numbers,
	openDocument,
	random,
	runForFile,
	shownSize,
} from "./support.ts";

test("pdf.n-up.two", async () => {
	const document = makeDocument(random("pdf.n-up.two"));
	const tool = await openDocument(document);
	const sheets = await runForFile(tool, "file.save-per-sheet", { pages: 2 });
	const saved = await pdfSummary(sheets.bytes);
	expect(saved.pages).toHaveLength(Math.ceil(document.pages / 2));
	for (const sheet of saved.pages.map(shownSize)) expect(sheet.width).toBeGreaterThan(sheet.height);
	for (const [index, sheet] of saved.pages.entries()) {
		const on = [2 * index + 1, 2 * index + 2].filter((page) => page <= document.pages);
		for (const page of numbers(document.pages)) {
			const [line = ""] = linesOf(document, page);
			if (on.includes(page)) expect(sheet.text, `sheet ${index + 1}`).toContain(line);
			else expect(sheet.text, `sheet ${index + 1}`).not.toContain(line);
		}
	}
});
