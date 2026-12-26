import { expect, test } from "vitest";
import { partOf } from "./part-of.ts";

test("A text is in the part of the document that names it", () => {
	expect(partOf(null)).toBe("Main Document");
	expect(partOf({ footer: "primary", section: 1 })).toBe("Headers and Footers");
	expect(partOf({ object: "Text Box 1" })).toBe("Text Boxes");
	expect(partOf({ endnote: 2 })).toBe("Endnotes");
});

test("A cell is in the part that its table is in", () => {
	const cell = { table: 1, row: 2, column: 1 };
	expect(partOf(cell)).toBe("Main Document");
	expect(partOf({ ...cell, in: { ...cell, in: { comment: 1 } } })).toBe("Comments");
});
