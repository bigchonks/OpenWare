/** A word of a text whose spelling is checked. */
export interface CheckedWord {
	/** The word as a dictionary holds it: with a straight apostrophe and no soft hyphens. */
	readonly word: string;
	readonly start: number;
	readonly end: number;
	/** The longer writings it is a part of, each of which may be correct where it alone is not, such as etc. or co-operate. */
	readonly within: readonly string[];
	/** Whether it is the second of two like words with only spaces between them. */
	readonly repeats: boolean;
}

const SOFT_HYPHEN = "\u00AD";

const PART = "[\\p{L}\\p{M}\\p{N}]+";
const WORD = `${PART}(?:(?:${SOFT_HYPHEN}+|['’])${PART})*`;
const WORDS = new RegExp(WORD, "gu");
/** Words joined by hyphens. */
const COMPOUNDS = new RegExp(`${WORD}(?:[-\u2010\u2011]${WORD})*`, "gu");
const CHUNKS = /\S+/g;
/** Only spaces, one at least, and the soft hyphens among them. */
const SPACES = /^\u00AD*[ \u00A0][ \u00A0\u00AD]*$/;

/** What tells an Internet or a file address from other text without spaces. */
const ADDRESSES: readonly RegExp[] = [
	/:\/\//,
	/(?:^|[^\p{L}\p{N}])www\./iu,
	/[^\s@]@[^\s@]/,
	/(?:^|[^\p{L}\p{N}])[a-z]:\\/iu,
	/\\\\[^\\]/,
	/[\p{L}\p{N}]\.(?:com|org|net|edu|gov|info|io)(?![\p{L}\p{N}])/iu,
];

function isAddress(chunk: string): boolean {
	return ADDRESSES.some((address) => address.test(chunk));
}

function isUppercase(word: string): boolean {
	return word === word.toUpperCase() && word !== word.toLowerCase();
}

/** A word as a dictionary holds it: with a straight apostrophe and no soft hyphens. */
export function plainWord(written: string): string {
	return written.replaceAll(SOFT_HYPHEN, "").replaceAll("’", "'");
}

/** The words of a stretch of text without spaces, which starts at `offset`. */
function wordsInChunk(chunk: string, offset: number): Omit<CheckedWord, "repeats">[] {
	return [...chunk.matchAll(COMPOUNDS)].flatMap((compound) => {
		const words = [...compound[0].matchAll(WORDS)];
		const joined = plainWord(compound[0]).replace(/[\u2010\u2011]/g, "-");
		return words.map((found) => {
			const word = plainWord(found[0]);
			const at = compound.index + found.index;
			const hasPoint = chunk.charAt(at + found[0].length) === ".";
			return {
				word,
				start: offset + at,
				end: offset + at + found[0].length,
				within: [...(words.length > 1 ? [joined] : []), ...(hasPoint ? [`${word}.`] : [])],
			};
		});
	});
}

/** Which words are left out as the spelling is checked: those in capitals, with numbers and in addresses. */
export interface LeftOut {
	readonly uppercase: boolean;
	readonly numbers: boolean;
	readonly addresses: boolean;
}

/** The words of a text to check, a number alone being none. */
export function wordsToCheck(text: string, leftOut: LeftOut): CheckedWord[] {
	const words = [...text.matchAll(CHUNKS)]
		.filter(([chunk]) => !(leftOut.addresses && isAddress(chunk)))
		.flatMap((found) => wordsInChunk(found[0], found.index));
	return words
		.map((each, index) => {
			const before = words[index - 1];
			const isAlike = before?.word.toLowerCase() === each.word.toLowerCase();
			const between = text.slice(before?.end ?? 0, each.start);
			return { ...each, repeats: isAlike && SPACES.test(between) };
		})
		.filter(({ word }) => !(leftOut.uppercase && isUppercase(word)))
		.filter(({ word }) => !(leftOut.numbers ? /\p{N}/u : /^\p{N}+$/u).test(word));
}
