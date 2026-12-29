// @vitest-environment node
import { describe, expect, it } from "vitest";
import { type MeasuredParagraph, textLines } from "./text-lines.ts";

/** A paragraph of characters each 10 pt wide. */
function measured(text: string, options: Partial<MeasuredParagraph> = {}): MeasuredParagraph {
	const widths = [...text].map(() => 10);
	return { text, widths, align: "l", marginLeft: 0, indent: 0, ...options };
}

const ranges = (paragraphs: MeasuredParagraph[], width: number) =>
	textLines(paragraphs, width).map(({ start, end }) => [start, end]);

describe("textLines", () => {
	it("breaks after spaces, which hang out of the line, and inside a word too long for one", () => {
		expect(ranges([measured("one two three")], 70)).toEqual([
			[0, 7],
			[8, 13],
		]);
		expect(ranges([measured("abcdefg")], 30)).toEqual([
			[0, 2],
			[3, 5],
			[6, 7],
		]);
	});

	it("breaks at line breaks and paragraphs, empty ones too", () => {
		expect(ranges([measured("a\v"), measured(""), measured("b")], 70)).toEqual([
			[0, 1],
			[2, 2],
			[3, 3],
			[4, 5],
		]);
	});

	it("goes on where the text has no room at all", () => {
		expect(ranges([measured("abc", { marginLeft: 50 })], 10)).toHaveLength(3);
	});

	it("places the characters by the alignment, margin and indent", () => {
		const places = (options: Partial<MeasuredParagraph>, width: number) =>
			textLines([measured("ab", options)], width)[0]?.places;
		expect(places({ marginLeft: 20, indent: 5 }, 100)).toEqual([25, 35, 45]);
		const mirrored = { marginLeft: 20, align: "r", isRightToLeft: true };
		expect(places(mirrored, 100)).toEqual([60, 70, 80]);
		expect(places({ align: "ctr" }, 100)).toEqual([40, 50, 60]);
		expect(places({ align: "r" }, Number.POSITIVE_INFINITY)).toEqual([-20, -10, 0]);
	});
});
