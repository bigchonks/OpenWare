import { expect, test } from "vitest";
import { firstLetters } from "./first-letters.ts";

test("The first letter is dropped with the marks that open the text", () => {
	expect(firstLetters("The quick")).toBe("T");
	expect(firstLetters("“The quick”")).toBe("“T");
	expect(firstLetters("E\u0301tude")).toBe("E\u0301");
	expect(firstLetters("😀 fox")).toBe("😀");
	expect(firstLetters("'")).toBe("'");
});

test("Nothing is dropped of a text that starts with no letter", () => {
	for (const text of ["", "  ", "\tThe", "\uFFFCThe", "\vThe"]) expect(firstLetters(text)).toBe("");
});
