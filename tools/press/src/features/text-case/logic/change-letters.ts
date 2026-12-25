/** What the letters of a text are changed to, as the items of Change Case name it. */
export type LetterCase = "sentence" | "lower" | "upper" | "capitalise" | "toggle";

/** The first letter of each word. A letter after an apostrophe inside a word, as in don't, is none. */
const WORD_STARTS = /(?<![\p{L}\p{M}\p{N}]['’]?)\p{L}/gu;
/** What may stand between the end of a sentence and the space after it: quotes, brackets and the mark of a note. */
const CLOSERS = /["'”’»)\]\uFFFC]/;

/** A text with its letters converted. One that would become several letters, such as ß, stays, so that every offset holds. */
function converted(text: string, convert: (letters: string) => string): string {
	const whole = convert(text);
	if (whole.length === text.length) return whole;
	return [...text]
		.map((letter) => {
			const changed = convert(letter);
			return changed.length === letter.length ? changed : letter;
		})
		.join("");
}

function lower(text: string): string {
	return converted(text, (letters) => letters.toLowerCase());
}

function upper(text: string): string {
	return converted(text, (letters) => letters.toUpperCase());
}

/** Whether the next letter starts a sentence, for a text read from its start. */
class SentenceReader {
	private isStart = true;
	/** Whether a full stop, or another mark that ends a sentence, came last. */
	private hasEnded = false;

	/** Reads one more character and tells whether it is the first letter of a sentence. */
	startsWith(character: string): boolean {
		if (/[\p{L}\p{N}]/u.test(character)) {
			const { isStart } = this;
			this.isStart = false;
			this.hasEnded = false;
			return isStart;
		}
		if (character === "\n" || (this.hasEnded && /\s/.test(character))) this.isStart = true;
		else if (/[.!?]/.test(character)) this.hasEnded = true;
		else if (!CLOSERS.test(character)) this.hasEnded = false;
		return false;
	}
}

function sentences(text: string): string {
	const reader = new SentenceReader();
	return [...lower(text)]
		.map((character) => (reader.startsWith(character) ? upper(character) : character))
		.join("");
}

function capitalised(text: string): string {
	return lower(text).replace(WORD_STARTS, upper);
}

function toggled(text: string): string {
	return [...text]
		.map((letter) => (letter === upper(letter) ? lower(letter) : upper(letter)))
		.join("");
}

const CHANGES: Readonly<Record<LetterCase, (text: string) => string>> = {
	sentence: sentences,
	lower,
	upper,
	capitalise: capitalised,
	toggle: toggled,
};

/** A text with its letters in another case, as long as it was. Each "\n" in it starts a paragraph. */
export function changeLetters(text: string, to: LetterCase): string {
	return CHANGES[to](text);
}
