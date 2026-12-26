import { isSpace, meaningOf } from "./search-codes.ts";
import type { SearchOptions } from "./search-options.ts";
import { asFewAsFit, type PatternStep, repeated, type TextPattern } from "./text-pattern.ts";

const ENDS_IN_WORD = /[\p{L}\p{N}\p{M}_]$/u;
const STARTS_WITH_WORD = /^[\p{L}\p{N}\p{M}_]/u;
const PUNCTUATION = /\p{P}/u;

/** The most units of text that one character takes. */
const LONGEST_CHARACTER = 2;

/** Whether the character before a place is of a word. */
function isAfterWord(text: string, at: number): boolean {
	return ENDS_IN_WORD.test(text.slice(Math.max(0, at - LONGEST_CHARACTER), at));
}

/** Whether the character after a place is of a word. */
function isBeforeWord(text: string, at: number): boolean {
	return STARTS_WITH_WORD.test(text.slice(at, at + LONGEST_CHARACTER));
}

/** Passes where no word goes on before. */
export const OUTSIDE_BEFORE: PatternStep = {
	kind: "place",
	fits: (text, at) => !isAfterWord(text, at),
};

/** Passes where no word goes on after. */
export const OUTSIDE_AFTER: PatternStep = {
	kind: "place",
	fits: (text, at) => !isBeforeWord(text, at),
};

/** Passes where a word starts. */
export const WORD_STARTS: PatternStep = {
	kind: "place",
	fits: (text, at) => !isAfterWord(text, at) && isBeforeWord(text, at),
};

/** Passes where a word ends. */
export const WORD_ENDS: PatternStep = {
	kind: "place",
	fits: (text, at) => isAfterWord(text, at) && !isBeforeWord(text, at),
};

/** A character whatever its capitals. */
function folded(character: string): string {
	return character.toUpperCase().toLowerCase();
}

/** Whether options have a search pass over a character as if it were not there. */
function isIgnored(character: string, options: SearchOptions): boolean {
	if (options.ignoreSpace && isSpace(character)) return true;
	return options.ignorePunctuation && PUNCTUATION.test(character);
}

/** Makes the steps of a pattern as the search options have them. */
export class StepMaker {
	private readonly options: SearchOptions;
	/** Whether capitals and small letters are told apart. */
	private readonly isExact: boolean;
	/** What passes over the characters that are ignored after one that is found. */
	private readonly ignored: TextPattern;

	constructor(options: SearchOptions) {
		const { ignorePunctuation, ignoreSpace, matchCase, wildcards } = options;
		this.options = options;
		this.isExact = matchCase || wildcards;
		this.ignored =
			ignorePunctuation || ignoreSpace
				? asFewAsFit([{ kind: "character", fits: (each) => isIgnored(each, options) }])
				: [];
	}

	/** Any character that passes a test. */
	any(fits: (character: string) => boolean): TextPattern {
		return [{ kind: "character", fits }, ...this.ignored];
	}

	/** One character, or nothing where that is ignored. */
	character(wanted: string): TextPattern {
		if (isIgnored(wanted, this.options)) return [];
		if (this.isExact) return this.any((each) => each === wanted);
		const same = folded(wanted);
		return this.any((each) => each === wanted || folded(each) === same);
	}

	/** Text that stands for itself. */
	text(text: string): TextPattern {
		return [...text].flatMap((character) => this.character(character));
	}

	/** What a code such as ^p finds, or undefined for one that stands for nothing. */
	code(number: string | undefined, sign: string | undefined): TextPattern | undefined {
		const meaning = meaningOf(number, sign);
		switch (meaning?.kind) {
			case "character":
				return this.character(meaning.character);
			case "any":
				return this.any(meaning.fits);
			case "spaces":
				return repeated(this.any(isSpace), { least: 1, most: undefined });
			case "item":
				return [meaning.step];
			default:
				return undefined;
		}
	}
}
