import { describe, expect, it } from "vitest";
import {
	nextCharacter,
	nextWord,
	previousCharacter,
	previousWord,
	sentenceAround,
	wordAround,
} from "./boundaries.ts";

describe("character steps", () => {
	it("take what reads as one character whole", () => {
		const family = "👨‍👩‍👧";
		expect(nextCharacter(`${family}!`, 0)).toBe(family.length);
		expect(previousCharacter(`a${family}`, 1 + family.length)).toBe(1);
	});
});

describe("word steps", () => {
	it("stop at the starts of words", () => {
		expect(nextWord("One two", 0)).toBe(4);
		expect(previousWord("One two", 7)).toBe(4);
		expect(previousWord("One two", 4)).toBe(0);
	});
});

describe("units around a place", () => {
	it("take the spaces after them", () => {
		expect(wordAround("The quick fox", 6)).toEqual([4, 10]);
		expect(sentenceAround("One ends. Two starts.", 2)).toEqual([0, 10]);
	});
});
