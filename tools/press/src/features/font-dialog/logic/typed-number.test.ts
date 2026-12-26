import { expect, test } from "vitest";
import { typedNumber } from "./typed-number.ts";

test("Reads a number with a point, a comma or a per cent sign, and nothing else", () => {
	expect(["10.5", " 10,5 ", "150 %"].map(typedNumber)).toEqual([10.5, 10.5, 150]);
	expect(["", "large", "12pt"].map(typedNumber)).toEqual([Number.NaN, Number.NaN, Number.NaN]);
});
