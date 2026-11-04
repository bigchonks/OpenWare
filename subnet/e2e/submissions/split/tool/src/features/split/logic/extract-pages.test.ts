import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { extractPages } from "./extract-pages.ts";

async function pdfOfWidths(widths: number[]): Promise<ArrayBuffer> {
	const document = await PDFDocument.create();
	for (const width of widths) document.addPage([width, 50]);
	return (await document.save()).slice().buffer;
}

describe("extractPages", () => {
	it("keeps only the chosen pages, in the chosen order", async () => {
		const result = await PDFDocument.load(
			await extractPages(await pdfOfWidths([10, 20, 30]), [2, 0]),
		);
		expect(result.getPages().map((page) => page.getWidth())).toEqual([30, 10]);
	});
});
