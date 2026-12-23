import { expect, it } from "vitest";
import { GREYS, HONEYCOMB } from "./honeycomb.ts";

it("holds each colour once, white in the middle and black at the end", () => {
	const colours = [...HONEYCOMB.flat(), ...GREYS];
	expect(HONEYCOMB.map((row) => row.length)).toEqual([
		7, 8, 9, 10, 11, 12, 13, 12, 11, 10, 9, 8, 7,
	]);
	expect(HONEYCOMB[6]?.[6]).toBe("#FFFFFF");
	expect(GREYS.at(-1)).toBe("#000000");
	expect(new Set(colours).size).toBe(colours.length);
});
