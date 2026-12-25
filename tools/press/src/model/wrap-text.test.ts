import { expect, test } from "vitest";
import { wrapText } from "./wrap-text.ts";

const measure = (text: string) => text.length;

test("Lines end at the spaces between words, and where the text has line ends", () => {
	expect(wrapText("Check this word\nplease", 10, measure)).toEqual([
		"Check this",
		"word",
		"please",
	]);
});

test("A word longer than a line is cut", () => {
	expect(wrapText("a abcdefgh", 3, measure)).toEqual(["a", "abc", "def", "gh"]);
	expect(wrapText("", 3, measure)).toEqual([""]);
});
