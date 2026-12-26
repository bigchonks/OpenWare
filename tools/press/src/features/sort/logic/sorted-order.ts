import { dateReader } from "./date-reader.ts";
import { numberReader } from "./number-reader.ts";

/** What a key compares: text by the alphabet, the first number in it, or the date in it. */
export type SortType = "Text" | "Number" | "Date";

/** A key to sort by, and what each of the things to sort has for it. */
export interface SortKey {
	readonly type: SortType;
	readonly isDescending: boolean;
	readonly texts: readonly string[];
}

/** The language that tells the alphabet and how numbers and dates are written, and whether capitals count. */
export interface SortAlphabet {
	readonly language: string;
	readonly isCaseSensitive: boolean;
}

/** Compares two of the things to sort, by their index. */
type Comparison = (one: number, other: number) => number;

function byText(texts: readonly string[], alphabet: SortAlphabet): Comparison {
	const collator = new Intl.Collator(alphabet.language, {
		caseFirst: "lower",
		sensitivity: alphabet.isCaseSensitive ? "variant" : "accent",
	});
	return (one, other) => collator.compare(texts[one] ?? "", texts[other] ?? "");
}

/** Compares numbers, and has what has none come first. */
function byNumber(numbers: readonly (number | undefined)[]): Comparison {
	return (one, other) => {
		const [mine, theirs] = [numbers[one], numbers[other]];
		if (mine === undefined || theirs === undefined) {
			return Number(mine !== undefined) - Number(theirs !== undefined);
		}
		return mine - theirs;
	};
}

function comparisonOf({ type, texts, isDescending }: SortKey, alphabet: SortAlphabet): Comparison {
	const { language } = alphabet;
	const readers = { Number: numberReader, Date: dateReader };
	const ascending =
		type === "Text" ? byText(texts, alphabet) : byNumber(texts.map(readers[type](language)));
	return isDescending ? (one, other) => ascending(other, one) : ascending;
}

/** The indexes of `count` things in their order by some keys, the first of which that differs deciding. Equal ones keep their order. */
export function sortedOrder(
	count: number,
	keys: readonly SortKey[],
	alphabet: SortAlphabet,
): number[] {
	const comparisons = keys.map((key) => comparisonOf(key, alphabet));
	const compare: Comparison = (one, other) => {
		for (const comparison of comparisons) {
			const difference = comparison(one, other);
			if (difference !== 0) return difference;
		}
		return 0;
	};
	return Array.from({ length: count }, (_, index) => index).sort(compare);
}
