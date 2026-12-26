import { OUTSIDE_AFTER, OUTSIDE_BEFORE, StepMaker } from "./pattern-steps.ts";
import { CODE, codedCharacter } from "./search-codes.ts";
import { type SearchOptions, USUAL_OPTIONS } from "./search-options.ts";
import type { PatternStep, TextPattern } from "./text-pattern.ts";
import { wildcardPattern } from "./wildcards.ts";

/** The pattern of text with codes in it. */
function codedPattern(findWhat: string, maker: StepMaker): TextPattern {
	const steps: PatternStep[] = [];
	let after = 0;
	for (const code of findWhat.matchAll(CODE)) {
		const [written, number, sign] = code;
		steps.push(...maker.text(findWhat.slice(after, code.index)));
		steps.push(...(maker.code(number, sign) ?? maker.text(written)));
		after = code.index + written.length;
	}
	return [...steps, ...maker.text(findWhat.slice(after))];
}

/** A pattern that finds only what starts or ends where a word does, as the options ask. */
function withinWords(pattern: TextPattern, options: SearchOptions): TextPattern {
	const isWhole = options.wholeWords && !options.wildcards;
	return [
		...(isWhole || options.prefix ? [OUTSIDE_BEFORE] : []),
		...pattern,
		...(isWhole || options.suffix ? [OUTSIDE_AFTER] : []),
	];
}

/** The pattern that finds `findWhat`, or undefined when nothing is to be found. Throws a problem for wildcards that make no pattern. */
export function searchPattern(
	findWhat: string,
	options: SearchOptions = USUAL_OPTIONS,
): TextPattern | undefined {
	const maker = new StepMaker(options);
	const pattern = options.wildcards
		? wildcardPattern(findWhat, maker)
		: codedPattern(findWhat, maker);
	return pattern.length === 0 ? undefined : withinWords(pattern, options);
}

/** Text to find that means itself, without codes and wildcards. */
export function plainSearch(text: string, { wildcards }: SearchOptions = USUAL_OPTIONS): string {
	const plain = text.replaceAll("^", "^^");
	return wildcards ? plain.replace(/[\\?*<>[\]{}()@]/g, "\\$&") : plain;
}

/** The replacement with the capitals of the text it takes the place of: a first capital, or all of them. */
function withCapitalsOf(matched: string, replacement: string): string {
	const letters = matched.replace(/\P{L}/gu, "");
	const isAllCapitals = letters === letters.toUpperCase() && letters !== letters.toLowerCase();
	if (isAllCapitals && [...letters].length > 1) return replacement.toUpperCase();
	if (!/^\p{Lu}/u.test(matched)) return replacement;
	return replacement.replace(/^./su, (first) => first.toUpperCase());
}

/** What a replacement can put in beside its own text. */
export interface ReplacedText {
	/** The text that was found. */
	readonly text: string;
	/** What the groups of the wildcards found. */
	readonly groups?: readonly string[];
	/** The text on the clipboard. */
	readonly copied?: string;
}

/** Finds a sign after a backslash, or a code. */
const ESCAPE_OR_CODE = /\\(.)|\^(?:u(\d{1,7})|(.))/gsu;

/** The text that a group of the wildcards found, by its number, or the sign itself for any other. */
function groupText(sign: string, groups: readonly string[]): string {
	return /[1-9]/.test(sign) ? (groups[Number(sign) - 1] ?? "") : sign;
}

/** The text that `replaceWith` puts in place of what was found. */
export function replacementFor(
	replaceWith: string,
	{ text: matched, groups = [], copied = "" }: ReplacedText,
	{ matchCase, wildcards }: SearchOptions = USUAL_OPTIONS,
): string {
	const own = new Map([
		["&", matched],
		["c", copied],
	]);
	const coded = (written: string, number?: string, sign?: string) =>
		codedCharacter(number, sign) ?? own.get(sign ?? "") ?? written;
	if (wildcards) {
		return replaceWith.replace(
			ESCAPE_OR_CODE,
			(written: string, escaped?: string, number?: string, sign?: string) =>
				escaped === undefined ? coded(written, number, sign) : groupText(escaped, groups),
		);
	}
	const text = replaceWith.replace(CODE, coded);
	return matchCase ? text : withCapitalsOf(matched, text);
}
