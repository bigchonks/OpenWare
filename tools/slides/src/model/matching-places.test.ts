import { expect, test } from "vitest";
import { GONE, matchingPlaces } from "./matching-places.ts";

const places = (before: string, after: string) => matchingPlaces(before.split(""), after.split(""));

test("Items keep their match around several changes", () => {
	expect(places("abc", "abc")).toEqual([0, 1, 2]);
	expect(places("abc", "xaby!c")).toEqual([1, 2, 5]);
	expect(places("abcd", "ad")).toEqual([0, GONE, GONE, 1]);
	expect(places("", "abc")).toEqual([]);
	expect(places("abc", "")).toEqual([GONE, GONE, GONE]);
});

test("Lists too long to compare whole match at their ends alone", () => {
	const places = matchingPlaces(
		["a", ...Array<string>(3000).fill("b"), "z"],
		["a", ...Array<string>(3000).fill("c"), "z"],
	);
	expect(places.filter((place) => place !== GONE)).toEqual([0, 3001]);
});
