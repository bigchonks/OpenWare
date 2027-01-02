import { expect, test } from "vitest";
import { countText } from "./count-text.ts";

const words = (text: string) => countText(text).words;

test("Words stand between spaces, tabs and breaks", () => {
	expect(words("The quick  brown\tfox\vjumps\fover.")).toBe(6);
	expect(words("  well-known - ")).toBe(2);
	expect(words(" \t")).toBe(0);
	expect(words("")).toBe(0);
});

test("Each Chinese or Japanese character is a word, without its punctuation", () => {
	expect(words("東京へ行く。")).toBe(5);
	expect(words("「東京」 is Tokyo")).toBe(4);
	expect(words("コーヒー")).toBe(4);
	expect(words("Word文書")).toBe(3);
});

test("Tabs and spaces count as characters with spaces, and breaks not at all", () => {
	expect(countText("a b\tc\vd\f")).toEqual({
		words: 4,
		characters: 4,
		charactersWithSpaces: 6,
	});
});

test("A character of two code units counts once", () => {
	expect(countText("😀 𠮷")).toEqual({ words: 2, characters: 2, charactersWithSpaces: 3 });
});

test("A long run of punctuation is counted at once", () => {
	expect(words(".".repeat(200_000))).toBe(1);
});
