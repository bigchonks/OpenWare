import { expect, test } from "vitest";
import { plainSearch, replacementFor, searchPattern } from "./search-pattern.ts";

function found(findWhat: string, text: string): string[] {
	const pattern = searchPattern(findWhat);
	return pattern === undefined ? [] : [...text.matchAll(pattern)].map(([match]) => match);
}

test("Text is found whatever its capitals, and signs mean themselves", () => {
	expect(found("north", "North, NORTH and northern")).toEqual(["North", "NORTH", "north"]);
	expect(found("a.b (c)", "a.b (c) axb (c)")).toEqual(["a.b (c)"]);
	expect(found("", "north")).toEqual([]);
});

test("Codes find the characters they stand for", () => {
	expect(found("a^pb", "a\nb a^pb")).toEqual(["a\nb"]);
	expect(found("^#^$", "7b 77 bb")).toEqual(["7b"]);
	expect(found("^u8364", "5 €")).toEqual(["€"]);
	expect(found("^u99999999", "5 €")).toEqual([]);
	expect(found("^^p", "^p\n")).toEqual(["^p"]);
	expect(found("^x", "^x")).toEqual(["^x"]);
	expect(found(plainSearch("2^p"), "2^p 2\n")).toEqual(["2^p"]);
});

test("A replacement takes the capitals of the text it replaces", () => {
	expect(replacementFor("outcomes", "Results")).toBe("Outcomes");
	expect(replacementFor("outcomes", "RESULTS")).toBe("OUTCOMES");
	expect(replacementFor("the", "A")).toBe("The");
	expect(replacementFor("East", "north")).toBe("East");
	expect(replacementFor("a^pb^^", "x")).toBe("a\nb^");
});
