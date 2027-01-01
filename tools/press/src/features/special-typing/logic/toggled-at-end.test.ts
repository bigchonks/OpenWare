import { expect, test } from "vitest";
import { type Codes, toggledAtEnd } from "./toggled-at-end.ts";

const CHARACTERS: readonly string[] = ["€", "Ω", "😀", "A"];

const codeOf = (character: string) =>
	(character.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, "0");

const codes: Codes = {
	codeOf,
	characterOf: (digits) =>
		CHARACTERS.find((each) => codeOf(each) === digits.toUpperCase().padStart(4, "0")),
};

test("A code becomes its character, with the U+ before it", () => {
	expect(toggledAtEnd("dog. 20AC", codes)).toEqual({ start: 5, end: 9, text: "€" });
	expect(toggledAtEnd("dog.u+03a9", codes)).toEqual({ start: 4, end: 10, text: "Ω" });
	expect(toggledAtEnd("1F600", codes)).toEqual({ start: 0, end: 5, text: "😀" });
});

test("The longest run of digits that names a character is the code", () => {
	expect(toggledAtEnd("dead20AC", codes)).toEqual({ start: 4, end: 8, text: "€" });
	expect(toggledAtEnd("x41", codes)).toEqual({ start: 1, end: 3, text: "A" });
});

test("Any other character becomes its code of four digits or more", () => {
	expect(toggledAtEnd("fox", codes)).toEqual({ start: 2, end: 3, text: "0078" });
	expect(toggledAtEnd("a😀", codes)).toEqual({ start: 1, end: 3, text: "1F600" });
	expect(toggledAtEnd("", codes)).toBeUndefined();
});
