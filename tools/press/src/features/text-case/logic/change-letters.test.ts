import { describe, expect, it } from "vitest";
import { changeLetters } from "./change-letters.ts";

describe("changeLetters", () => {
	it("starts each sentence and each paragraph with a capital", () => {
		const text = 'GOOD NEWS. "SEE you," HE said. (it IS late!) 3 DOGS\nnext';
		expect(changeLetters(text, "sentence")).toBe(
			'Good news. "See you," he said. (It is late!) 3 dogs\nNext',
		);
	});

	it("starts each word with a capital, but not what follows an apostrophe or a digit in it", () => {
		expect(changeLetters("DON'T 'quote' a well-known 3rd élan", "capitalise")).toBe(
			"Don't 'Quote' A Well-Known 3rd Élan",
		);
	});

	it("swaps capitals and small letters", () => {
		expect(changeLetters("Good NEWS 1", "toggle")).toBe("gOOD news 1");
	});

	it("keeps a letter that would become two", () => {
		expect(changeLetters("straße", "upper")).toBe("STRAßE");
		expect(changeLetters("İzmir", "lower")).toBe("İzmir");
	});
});
