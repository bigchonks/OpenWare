import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { reversePages } from "./reverse-pages.ts";

describe("reversePages", () => {
	it("puts the last page first", async () => {
		const document = await PDFDocument.create();
		for (const height of [100, 200, 300]) document.addPage([50, height]);
		const result = await reversePages((await document.save()).slice().buffer);
		const reversed = await PDFDocument.load(result.data);
		expect(reversed.getPages().map((page) => page.getHeight())).toEqual([300, 200, 100]);
		expect(result.pages).toBe(3);
	});

	it("rejects data that is not a PDF", async () => {
		await expect(reversePages(new TextEncoder().encode("plain").buffer)).rejects.toThrow();
	});
});
