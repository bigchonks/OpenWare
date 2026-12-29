import { expect, test } from "vitest";
import { changedFormat } from "./changed-format.ts";

test("An effect that is ticked clears the one it excludes, and one unticked clears none", () => {
	expect(changedFormat({ subscript: true }, { superscript: true })).toEqual({
		subscript: false,
		superscript: true,
	});
	expect(changedFormat({}, { smallCaps: false })).toEqual({ smallCaps: false });
});

test("A number starts anew when what it is for changes", () => {
	const typed = { spacing: "Expanded", spacingBy: 5, size: 20 };
	expect(changedFormat(typed, { spacing: "Condensed" })).toEqual({
		spacing: "Condensed",
		size: 20,
	});
	expect(changedFormat(typed, { spacingBy: 6 })).toEqual({ ...typed, spacingBy: 6 });
});
