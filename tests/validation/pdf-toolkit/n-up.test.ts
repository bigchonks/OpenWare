import { pdfSummary } from "@openware/e2e/documents";
import { expect, test } from "vitest";
import { openPdf, runForFile, shownSize } from "./support.ts";

test("pdf.n-up.two", async () => {
	const tool = await openPdf();
	const sheets = await runForFile(tool, "file.save-per-sheet", { pages: 2 });
	const saved = await pdfSummary(sheets.bytes);
	expect(saved.pages).toHaveLength(2);
	for (const sheet of saved.pages.map(shownSize)) expect(sheet.width).toBeGreaterThan(sheet.height);
	const [first, second] = saved.pages.map((sheet) => sheet.text);
	expect(first).toContain("Alpha page 1");
	expect(first).toContain("Alpha page 2");
	expect(first).not.toContain("Alpha page 3");
	expect(second).toContain("Alpha page 3");
	expect(second).not.toMatch(/Alpha page [12]\b/);
});
