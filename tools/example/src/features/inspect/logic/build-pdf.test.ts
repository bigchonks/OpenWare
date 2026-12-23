import { describe, expect, it } from "vitest";
import { buildPdf } from "./build-pdf.ts";

const textOf = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

describe("buildPdf", () => {
	it("writes the text's lines on an A4 page, with every object where the table says", () => {
		const pdf = textOf(buildPdf("one\ntwo (2)\n"));
		expect(pdf.startsWith("%PDF-1.4\n")).toBe(true);
		expect(pdf).toContain("(one) Tj T*\n(two \\(2\\)) Tj T*");
		expect(pdf).toContain("/Count 1 ");
		const offsets = [...pdf.matchAll(/^(\d{10}) 00000 n $/gm)].map((match) => Number(match[1]));
		expect(offsets).toHaveLength(5);
		for (const [index, offset] of offsets.entries()) {
			expect(pdf.slice(offset).startsWith(`${index + 1} 0 obj\n`)).toBe(true);
		}
		expect(pdf.slice(Number(/startxref\n(\d+)/.exec(pdf)?.[1])).startsWith("xref\n")).toBe(true);
	});

	it("goes on to another page, and prints a character the font lacks as ?", () => {
		const pdf = textOf(buildPdf(Array.from({ length: 60 }, (_, line) => `é${line}`).join("\n")));
		expect(pdf).toContain("/Count 2 ");
		expect(pdf).toContain("(?59) Tj");
	});
});
