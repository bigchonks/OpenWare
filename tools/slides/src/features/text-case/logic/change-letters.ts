/** The ways to change the letters of a text. */
export type LetterCase = "sentence" | "lower" | "upper" | "capitalise" | "toggle";

const LETTER = /\p{L}/u;
/** What a word is made of, besides the apostrophes inside it. */
const WORD_CHARACTER = /[\p{L}\p{M}\p{N}_]/u;
const APOSTROPHES = "'’";
const SENTENCE_ENDS = ".!?…";

/** Every character in small letters. A text is lowered as a whole where it can be, as a Greek sigma depends on its place in the word. */
function lowered(characters: readonly string[]): string[] {
	const whole = [...characters.join("").toLowerCase()];
	if (whole.length === characters.length) return whole;
	return characters.map((character) => character.toLowerCase());
}

/** A letter as a word starts with it, such as Ss for ß. */
function capital(letter: string): string {
	const [first = "", ...rest] = letter.toUpperCase();
	return first + rest.join("").toLowerCase();
}

/** Whether the character at `index` is a letter that starts a word. */
function startsWord(characters: readonly string[], index: number): boolean {
	const before = characters[index - 1] ?? "";
	const isInside = before !== "" && APOSTROPHES.includes(before);
	const last = isInside ? characters[index - 2] : before;
	return LETTER.test(characters[index] ?? "") && !WORD_CHARACTER.test(last ?? "");
}

function capitalised(characters: readonly string[]): string[] {
	return characters.map((character, index) =>
		startsWord(characters, index) ? capital(character) : character,
	);
}

/** The positions of the letters that sentences start with. One that starts with a number has none. */
function sentenceStarts(characters: readonly string[]): Set<number> {
	const starts = new Set<number>();
	let isAtStart = true;
	let isEnded = false;
	for (const [index, character] of characters.entries()) {
		if (WORD_CHARACTER.test(character)) {
			if (isAtStart && LETTER.test(character)) starts.add(index);
			isAtStart = false;
			isEnded = false;
		} else if (SENTENCE_ENDS.includes(character)) {
			isEnded = true;
		} else if (/\s/.test(character)) {
			isAtStart ||= isEnded;
		}
	}
	return starts;
}

function inSentenceCase(characters: readonly string[]): string[] {
	const starts = sentenceStarts(characters);
	return lowered(characters).map((letter, index) => (starts.has(index) ? capital(letter) : letter));
}

function toggled(character: string): string {
	const small = character.toLowerCase();
	return character === small ? character.toUpperCase() : small;
}

const CHANGES: Readonly<Record<LetterCase, (characters: readonly string[]) => string[]>> = {
	sentence: inSentenceCase,
	lower: lowered,
	upper: (characters) => characters.map((character) => character.toUpperCase()),
	capitalise: capitalised,
	toggle: (characters) => characters.map(toggled),
};

/** What each character of a text becomes in another case. */
export function changeLetters(
	characters: readonly string[],
	letterCase: LetterCase,
): readonly string[] {
	return CHANGES[letterCase](characters);
}
