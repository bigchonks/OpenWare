import { expect, test } from "vitest";
import { resultSnippet } from "./result-snippet.ts";

test("A short paragraph shows whole, on one line and without those beside it", () => {
	expect(resultSnippet("Title\nThe quick\tbrown fox\nEnd", 10, 15)).toEqual({
		before: "The ",
		match: "quick",
		after: " brown fox",
	});
});

test("A match over two paragraphs shows with the rest of both", () => {
	expect(resultSnippet("Title\nThe quick\nbrown fox\nEnd", 10, 21)).toEqual({
		before: "The ",
		match: "quick brown",
		after: " fox",
	});
});

test("A long text is cut between words on both sides", () => {
	const words = "one two three four five six seven eight nine ten ".repeat(4);
	const start = words.indexOf("six", 60);
	const { before, match, after } = resultSnippet(words, start, start + 3);
	expect(before).toBe("…two three four five ");
	expect(match).toBe("six");
	expect(after).toBe(" seven eight nine ten one two three four five six seven…");
});
