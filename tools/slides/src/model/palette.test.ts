// @vitest-environment node
import { expect, it } from "vitest";
import { greyPalette, honeycombPalette } from "./palette.ts";

it("lays a honeycomb of different colours around white, and greys down to black", () => {
	const rows = honeycombPalette();
	expect(rows.map((row) => row.length)).toEqual([7, 8, 9, 10, 11, 12, 13, 12, 11, 10, 9, 8, 7]);
	expect(rows[6]?.[6]).toBe("#FFFFFF");
	expect(new Set(rows.flat()).size).toBe(127);
	expect(new Set(greyPalette()).size).toBe(14);
	expect(greyPalette().at(-1)).toBe("#000000");
});
