// @vitest-environment node
import { describe, expect, it } from "vitest";
import { changeLetters, type LetterCase } from "./change-letters.ts";

const changed = (text: string, letterCase: LetterCase) =>
	changeLetters([...text], letterCase).join("");

describe("changeLetters", () => {
	it.each<[LetterCase, string, string]>([
		["sentence", "AGENDA ITEMS. NEXT STEPS", "Agenda items. Next steps"],
		["sentence", '(ONE) "TWO?" THREE 2.5 V', '(One) "two?" Three 2.5 v'],
		["sentence", "3 THINGS! 4 MORE.\vLAST", "3 things! 4 more.\vLast"],
		["capitalise", "don't STOP 'til 3rd o’clock", "Don't STOP 'Til 3rd O’clock"],
		["capitalise", "ßa élan", "Ssa Élan"],
		["toggle", "Quarterly Review 1", "qUARTERLY rEVIEW 1"],
		["upper", "straße", "STRASSE"],
		["lower", "ΟΔΟΣ İ", "οδοσ i̇"],
		["lower", "ΟΔΟΣ", "οδος"],
	])("puts text in %s case: %s", (letterCase, text, expected) => {
		expect(changed(text, letterCase)).toBe(expected);
	});

	it("answers as many items as it is given", () => {
		for (const letterCase of ["sentence", "lower", "upper", "capitalise", "toggle"] as const) {
			expect(changeLetters([..."İß𝒳 ﬁ. x"], letterCase)).toHaveLength(8);
		}
	});

	it("reads long text without sentences in a moment", () => {
		const text = ". ".repeat(200_000);
		expect(changed(text, "sentence")).toBe(text);
	});
});
