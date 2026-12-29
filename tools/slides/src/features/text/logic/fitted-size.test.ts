// @vitest-environment node
import { expect, it } from "vitest";
import { fittedSize } from "./fitted-size.ts";

const NONE = { unit: "points", value: 0 } as const;
const PARAGRAPH = {
	sizes: [10, 10, 20],
	endSize: 10,
	marginLeft: 0,
	indent: 0,
	lineSpacing: { unit: "lines", value: 1 },
	spaceBefore: { unit: "points", value: 5 },
	spaceAfter: NONE,
} as const;

it("adds up the lines, each as high as its largest character, and the space between paragraphs", () => {
	const lines = [
		{ start: 0, end: 1, places: [0, 30] },
		{ start: 2, end: 3, places: [0, 12] },
	];
	const size = fittedSize([
		{ ...PARAGRAPH, lines },
		{ ...PARAGRAPH, sizes: [], lines: [{ start: 0, end: 0, places: [0] }] },
	]);
	expect(size.width).toBe(30);
	expect(size.height).toBeCloseTo(12 + 24 + 5 + 12);
});
