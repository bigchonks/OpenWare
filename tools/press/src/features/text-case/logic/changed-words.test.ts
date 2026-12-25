import { expect, it } from "vitest";
import { changedWords } from "./changed-words.ts";

it("joins changed words next to each other and leaves the others out", () => {
	expect(changedWords("the QUICK fox a  dog", "The quick fox A  Dog")).toEqual([
		{ from: 0, to: 9 },
		{ from: 14, to: 20 },
	]);
	expect(changedWords("one two", "one two")).toEqual([]);
});
