import { expect, test } from "vitest";
import { isOneLetterApart } from "./is-one-letter-apart.ts";

test("A letter typed or deleted anywhere is one letter", () => {
	expect(isOneLetterApart("", "a")).toBe(true);
	expect(isOneLetterApart("a cat", "a coat")).toBe(true);
	expect(isOneLetterApart("a coat", "a coa")).toBe(true);
});

test("Another text is more, however long it is", () => {
	expect(isOneLetterApart("a cat", "a cat")).toBe(false);
	expect(isOneLetterApart("a cat", "a goat")).toBe(false);
	expect(isOneLetterApart("a cat", "a cat up")).toBe(false);
});
