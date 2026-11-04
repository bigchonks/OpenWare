import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { pageCountOf } from "./page-count-of.ts";

describe("pageCountOf", () => {
	it("counts pages, and gives null for data that is not a PDF", async () => {
		const document = await PDFDocument.create();
		document.addPage();
		document.addPage();
		expect(await pageCountOf((await document.save()).slice().buffer)).toBe(2);
		expect(await pageCountOf(new TextEncoder().encode("text").buffer)).toBeNull();
	});
});
