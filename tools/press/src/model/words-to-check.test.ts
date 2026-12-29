import { expect, test } from "vitest";
import { wordsToCheck } from "./words-to-check.ts";

const USUAL = { uppercase: true, numbers: true, addresses: true };
const words = (text: string) => wordsToCheck(text, USUAL).map(({ word }) => word);

test("Takes the words of a text without its punctuation", () => {
	expect(wordsToCheck("Well, don’t!", USUAL)).toMatchObject([
		{ word: "Well", start: 0, end: 4 },
		{ word: "don't", start: 6, end: 11 },
	]);
});

test("Leaves out words in capitals, with numbers and in addresses", () => {
	expect(words("NASA recieve2 www.recieve.com")).toEqual([]);
	expect(
		words("(http://a.example/recieve) me@recieve.org C:\\recieve\\teh.txt recieve.com"),
	).toEqual([]);
	expect(words("Read this.Then go")).toEqual(["Read", "this", "Then", "go"]);
});

test("Tells the second of two like words with only spaces between them", () => {
	const repeated = (text: string) => wordsToCheck(text, USUAL).filter(({ repeats }) => repeats);
	expect(repeated("The the  the")).toMatchObject([
		{ start: 4, end: 7 },
		{ start: 9, end: 12 },
	]);
	expect(repeated("had, had it\tit HA HA 10 10 -- well-well")).toEqual([]);
});

test("Gives the longer writings that a word is a part of", () => {
	expect(wordsToCheck("a co-operate etc.", USUAL).map(({ within }) => within)).toEqual([
		[],
		["co-operate"],
		["co-operate"],
		["etc."],
	]);
});

test("Reads a word over a soft hyphen in it, but takes none at its end", () => {
	expect(wordsToCheck("re\u00ADceive\u00AD now", USUAL)).toMatchObject([
		{ word: "receive", start: 0, end: 8 },
		{ word: "now", start: 10, end: 13 },
	]);
});

test("checks capitals, words with numbers and addresses once they are not left out", () => {
	const none = { uppercase: false, numbers: false, addresses: false };
	const found = wordsToCheck("ABC b2b 2024 www.example.com", none).map(({ word }) => word);
	expect(found).toEqual(["ABC", "b2b", "www", "example", "com"]);
});
