import { expect, test } from "vitest";
import { closeWords } from "./close-words.ts";

test("Finds the words that a few slips away from the misspelt one, the closest first", () => {
	const words = ["openware", "openwarely", "unrelated", "openwarley"];
	expect(closeWords("openwarley", words)).toEqual(["openwarley", "openwarely", "openware"]);
});

test("Allows a short word one slip alone", () => {
	expect(closeWords("abd", ["abc", "axy"])).toEqual(["abc"]);
});

test("Keeps the capital first letter of the word it replaces", () => {
	expect(closeWords("Openwarly", ["openwarely"])).toEqual(["Openwarely"]);
});
