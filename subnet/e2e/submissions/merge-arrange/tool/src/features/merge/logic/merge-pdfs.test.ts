import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { mergePdfs } from "./merge-pdfs.ts";

async function pdfSized(widths: number[]): Promise<ArrayBuffer> {
	const document = await PDFDocument.create();
	for (const width of widths) document.addPage([width, 100]);
	const bytes = await document.save();
	return bytes.slice().buffer;
}

describe("mergePdfs", () => {
	it("keeps every page in source order", async () => {
		const merged = await PDFDocument.load(
			await mergePdfs([await pdfSized([100, 200]), await pdfSized([300])]),
		);
		expect(merged.getPages().map((page) => page.getWidth())).toEqual([100, 200, 300]);
	});
});
