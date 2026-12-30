import { expect, it } from "vitest";
import { movedCaret } from "./moved-caret.ts";

it.each([
	{ what: "words put in before it", before: "one two", after: "zero one two", caret: 3, moved: 8 },
	{ what: "words put in after it", before: "one two", after: "one two three", caret: 3, moved: 3 },
	{ what: "words taken out", before: "one two three", after: "two three", caret: 7, moved: 3 },
	{ what: "the words around it replaced", before: "one two", after: "six", caret: 5, moved: 3 },
	{ what: "nothing", before: "one", after: "one", caret: 2, moved: 2 },
])("keeps its place with $what", ({ before, after, caret, moved }) => {
	expect(movedCaret(before, after, caret)).toBe(moved);
});
