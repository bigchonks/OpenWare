// @vitest-environment node
import { expect, test } from "vitest";
import { matchesIn } from "./matches-in.ts";

const search = { findWhat: "es", matchCase: false, wholeWords: false };

test("finds every match from an offset on, whatever its capitals", () => {
	const text = "Results\nESes";
	expect(matchesIn(text, search)).toEqual([
		{ start: 1, end: 3 },
		{ start: 8, end: 10 },
		{ start: 10, end: 12 },
	]);
	expect(matchesIn(text, search, 2)).toHaveLength(2);
	expect(matchesIn(text, { ...search, matchCase: true })).toHaveLength(2);
});

test("keeps offsets after letters that are longer without capitals", () => {
	expect(matchesIn("İİ Es", search)).toEqual([{ start: 3, end: 5 }]);
});

test("finds only whole words, in any script", () => {
	const plan = { findWhat: "plan", matchCase: false, wholeWords: true };
	expect(matchesIn("Plans, éplan, plan_b, 𝒜plan", plan)).toEqual([]);
	expect(matchesIn("Plans (plan)", plan)).toEqual([{ start: 7, end: 11 }]);
});

test("finds nothing for no text, and matches that do not overlap", () => {
	expect(matchesIn("text", { ...search, findWhat: "" })).toEqual([]);
	expect(matchesIn("aaaaa", { ...search, findWhat: "aa" })).toHaveLength(2);
});
