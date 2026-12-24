import { expect, test } from "vitest";
import { numberText } from "./number-text.ts";

test.each([
	[27, "upperLetter", "AA"],
	[4, "lowerRoman", "iv"],
	[7, "decimalZero", "07"],
	[12, "001, 002, 003, ...", "012"],
	[3, "none", ""],
	[21, "ordinal", "21st"],
	[112, "ordinal", "112th"],
	[21, "cardinalText", "Twenty-one"],
	[12_340, "cardinalText", "Twelve thousand three hundred forty"],
	[1, "ordinalText", "First"],
	[20, "ordinalText", "Twentieth"],
	[32, "ordinalText", "Thirty-second"],
	[1e9, "ordinalText", "1000000000"],
	[0, "upperRoman", "0"],
	[5, "toString", "5"],
])("%i in %s reads %s", (value, format, text) => {
	expect(numberText(value, format)).toBe(text);
});
