import { changeLetters, type LetterCase } from "./change-letters.ts";

/** The end of a text whose last sentence is whole. */
const SENTENCE_END = /[.!?]["'”’»)\]\uFFFC]*\s*$/;

/** The case that Shift+F3 gives a text: from small letters to capitalised ones, to capitals and back to small letters. */
export function nextCase(text: string): LetterCase {
	const isIn = (each: LetterCase) => text === changeLetters(text, each);
	const capitalised = SENTENCE_END.test(text) ? "sentence" : "capitalise";
	// Capitals come first, as a letter alone is capitalised in capitals too.
	if (isIn("upper")) return "lower";
	if (isIn("lower")) return capitalised;
	return isIn(capitalised) ? "upper" : "lower";
}
