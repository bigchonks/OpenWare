import { expect, it, vi } from "vitest";
import { paperRules, printScale } from "./print-pages.ts";

vi.mock("pdfjs-dist", () => ({ GlobalWorkerOptions: {} }));

it("draws a page at 300 dots per inch, and a page too large for a canvas with fewer", () => {
	expect(printScale(595.28, 841.89)).toBeCloseTo(300 / 72);
	const [width, height] = [2384, 3370];
	const scale = printScale(width, height);
	expect(scale).toBeLessThan(300 / 72);
	expect(width * scale * height * scale).toBeCloseTo(16_000_000);
});

it("gives each page its own paper size, named once for each size", () => {
	const portrait = { width: 595.5, height: 842 };
	const landscape = { width: 842, height: 595.5 };
	const { css, names } = paperRules([portrait, landscape, portrait]);
	expect(names).toEqual(["sheet-1", "sheet-2", "sheet-1"]);
	expect(css.split("\n")).toEqual([
		"@page { size: 595.5pt 842pt; margin: 0; }",
		"@page sheet-1 { size: 595.5pt 842pt; margin: 0; }",
		"@page sheet-2 { size: 842pt 595.5pt; margin: 0; }",
	]);
});
