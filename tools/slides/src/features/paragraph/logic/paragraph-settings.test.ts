// @vitest-environment node
import { describe, expect, it } from "vitest";
import { paragraphSettings } from "./paragraph-settings.ts";

const NONE = { unit: "points", value: 0 } as const;
const PLAIN = {
	align: "l",
	marginLeft: 0,
	indent: 0,
	lineSpacing: { unit: "lines", value: 1 },
	spaceBefore: NONE,
	spaceAfter: NONE,
	end: { size: 20 },
} as const;

describe("paragraphSettings", () => {
	it("shows a hanging indent, and spacing that is a share of the line in points", () => {
		const spaceBefore = { unit: "lines", value: 0.5 } as const;
		const paragraph = { ...PLAIN, marginLeft: 36, indent: -18, spaceBefore };
		expect(paragraphSettings(paragraph)).toEqual({
			alignment: "Left",
			beforeText: 36,
			special: "Hanging",
			by: 18,
			before: 12,
			after: 0,
			lineSpacing: "Single",
			at: null,
		});
	});

	it("names the line spacings that have a name, and gives the others their number", () => {
		const lines = (unit: "lines" | "points", value: number) => {
			const { lineSpacing, at } = paragraphSettings({ ...PLAIN, lineSpacing: { unit, value } });
			return [lineSpacing, at];
		};
		expect(lines("lines", 1.5)).toEqual(["1.5 lines", null]);
		expect(lines("lines", 0.9)).toEqual(["Multiple", 0.9]);
		expect(lines("points", 30)).toEqual(["Exactly", 30]);
	});

	it("starts a setting that takes a number with a usual one until it is typed", () => {
		expect(paragraphSettings(PLAIN, { special: "First line" }).by).toBe(36);
		expect(paragraphSettings(PLAIN, { special: "First line", by: 0 }).by).toBe(0);
		expect(paragraphSettings(PLAIN, { by: 10 }).by).toBeNull();
		expect(paragraphSettings(PLAIN, { lineSpacing: "Exactly" }).at).toBe(24);
		expect(paragraphSettings(PLAIN, { lineSpacing: "Multiple" }).at).toBe(3);
		expect(paragraphSettings(PLAIN, { lineSpacing: "Multiple", at: 1.1 }).at).toBe(1.1);
	});
});
