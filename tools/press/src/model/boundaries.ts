const words = new Intl.Segmenter("en", { granularity: "word" });
const sentences = new Intl.Segmenter("en", { granularity: "sentence" });
const characters = new Intl.Segmenter("en", { granularity: "grapheme" });

/** Where the words, sentences or characters of a text start. */
type Starts = readonly number[];

function startsIn(segmenter: Intl.Segmenter, text: string): number[] {
	return [...segmenter.segment(text)].map(({ index }) => index);
}

/** Where words start: each takes the spaces after it, and punctuation counts as a word. */
function wordStarts(text: string): number[] {
	return startsIn(words, text).filter(
		(start) => start === 0 || !/^ /.test(text.slice(start, start + 1)),
	);
}

function next(starts: Starts, offset: number, end: number): number {
	return starts.find((start) => start > offset) ?? end;
}

function previous(starts: Starts, offset: number): number {
	return starts.findLast((start) => start < offset) ?? 0;
}

/** The offset after the character at `offset`. */
export function nextCharacter(text: string, offset: number): number {
	return next(startsIn(characters, text), offset, text.length);
}

/** The offset before the character that ends at `offset`. */
export function previousCharacter(text: string, offset: number): number {
	return previous(startsIn(characters, text), offset);
}

export function nextWord(text: string, offset: number): number {
	return next(wordStarts(text), offset, text.length);
}

export function previousWord(text: string, offset: number): number {
	return previous(wordStarts(text), offset);
}

/** The start and end of what holds the character after `offset`, or the last one's at the text's end. */
function around(starts: Starts, text: string, offset: number): readonly [number, number] {
	const at = Math.min(offset, Math.max(0, text.length - 1));
	return [previous(starts, at + 1), next(starts, at, text.length)];
}

/** The word at `offset` with the spaces after it. */
export function wordAround(text: string, offset: number): readonly [number, number] {
	return around(wordStarts(text), text, offset);
}

/** The word that an offset is inside, or undefined at its edges and outside words. */
export function wordInside(text: string, offset: number): readonly [number, number] | undefined {
	const around = words.segment(text).containing(offset);
	if (around === undefined || !around.isWordLike || around.index === offset) return undefined;
	return [around.index, around.index + around.segment.length];
}

/** The sentence at `offset` with the spaces after it. */
export function sentenceAround(text: string, offset: number): readonly [number, number] {
	return around(startsIn(sentences, text), text, offset);
}
