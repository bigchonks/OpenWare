/** How much a text holds. */
export interface TextCount {
	readonly words: number;
	/** Its characters without spaces and tabs. */
	readonly characters: number;
	readonly charactersWithSpaces: number;
}

/** The characters of Chinese and Japanese, which are written without spaces: each is a word. */
const IDEOGRAPH = "[\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}ー]";

/** A Chinese or Japanese character with the punctuation around it, or a run of other characters between spaces. */
const WORD = new RegExp(`\\p{P}*${IDEOGRAPH}\\p{P}*|(?:(?!${IDEOGRAPH})\\S)+`, "gu");

const SPACES = /\s/gu;

/** The characters that break a line, a column or a page, which end a word but are none that a reader sees. */
const BREAKS = /[\n\v\f\r]/gu;

/** How many characters a text has, one that takes two code units counting once. */
function lengthOf(text: string): number {
	return Array.from(text).length;
}

/** Counts the words and characters of a text. */
export function countText(text: string): TextCount {
	return {
		words: text.match(WORD)?.length ?? 0,
		characters: lengthOf(text.replaceAll(SPACES, "")),
		charactersWithSpaces: lengthOf(text.replaceAll(BREAKS, "")),
	};
}
