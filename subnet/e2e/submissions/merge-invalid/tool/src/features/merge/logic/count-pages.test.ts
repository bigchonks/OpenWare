import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { countPages } from "./count-pages.ts";

async function pdfWith(pages: number): Promise<ArrayBuffer> {
	const document = await PDFDocument.create();
	for (let index = 0; index < pages; index++) document.addPage();
	const bytes = await document.save();
	return bytes.slice().buffer;
}

describe("countPages", () => {
	it("counts the pages of a PDF", async () => {
		expect(await countPages(await pdfWith(3))).toBe(3);
	});

	it("rejects data that is not a PDF", async () => {
		await expect(countPages(new TextEncoder().encode("notes").buffer)).rejects.toThrow();
	});
});
