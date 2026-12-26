import { expect, test } from "vitest";
import { plainSearch, replacementFor, searchPattern } from "./search-pattern.ts";
import { findText } from "./text-pattern.ts";

function found(findWhat: string, text: string): string[] {
	const pattern = searchPattern(findWhat);
	const texts: string[] = [];
	const source = { text, itemEnd: () => undefined };
	let match = pattern && findText(pattern, source, 0);
	while (pattern !== undefined && match !== undefined) {
		texts.push(text.slice(match.start, match.end));
		match = findText(pattern, source, match.end);
	}
	return texts;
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
	expect(replacementFor("outcomes", { text: "Results" })).toBe("Outcomes");
	expect(replacementFor("outcomes", { text: "RESULTS" })).toBe("OUTCOMES");
	expect(replacementFor("the", { text: "A" })).toBe("The");
	expect(replacementFor("East", { text: "north" })).toBe("East");
	expect(replacementFor("a^pb^^", { text: "x" })).toBe("a\nb^");
});
