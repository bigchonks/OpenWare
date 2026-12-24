import { characterAt } from "./parse-xml.ts";

/** The characters that codes stand for, both in the text to find and in the one put in its place. */
const CHARACTERS: Readonly<Record<string, string>> = {
	p: "\n",
	t: "\t",
	l: "\v",
	"+": "\u2014",
	"=": "\u2013",
	s: "\u00A0",
	"~": "\u2011",
	"-": "\u00AD",
	"%": "§",
	v: "¶",
	"^": "^",
};

/** What codes that stand for any character of a kind find. */
const KINDS: Readonly<Record<string, string>> = {
	"?": "[^\\n]",
	"#": "\\p{Nd}",
	$: "\\p{L}",
};

/** Finds a code: a character by its number, such as ^u8364, or a caret with the sign after it. */
const CODE = /\^(?:u(\d{1,7})|(.))/gsu;

/** The largest number a character has. */
const LAST_CHARACTER = 0x10ffff;

/** The character a code stands for, or undefined for one that stands for none. */
function characterOf(number: string | undefined, sign: string | undefined): string | undefined {
	if (number === undefined) return CHARACTERS[sign ?? ""];
	const code = Number.parseInt(number, 10);
	return code > 0 && code <= LAST_CHARACTER ? characterAt(code) : undefined;
}

/** Text as a pattern that finds it alone. */
function exactly(text: string): string {
	return text.replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&");
}

/** The pattern that finds `findWhat`, whatever its capitals, or undefined when that is empty. */
export function searchPattern(findWhat: string): RegExp | undefined {
	if (findWhat === "") return undefined;
	let source = "";
	let after = 0;
	for (const code of findWhat.matchAll(CODE)) {
		const [written, number, sign] = code;
		const found = KINDS[sign ?? ""] ?? exactly(characterOf(number, sign) ?? written);
		source += exactly(findWhat.slice(after, code.index)) + found;
		after = code.index + written.length;
	}
	return new RegExp(source + exactly(findWhat.slice(after)), "giu");
}

/** Text to find that means itself, without codes. */
export function plainSearch(text: string): string {
	return text.replaceAll("^", "^^");
}

/** The replacement with the capitals of the text it takes the place of: a first capital, or all of them. */
function withCapitalsOf(matched: string, replacement: string): string {
	const letters = matched.replace(/\P{L}/gu, "");
	const isAllCapitals = letters === letters.toUpperCase() && letters !== letters.toLowerCase();
	if (isAllCapitals && [...letters].length > 1) return replacement.toUpperCase();
	if (!/^\p{Lu}/u.test(matched)) return replacement;
	return replacement.replace(/^./su, (first) => first.toUpperCase());
}

/** The text that `replaceWith` puts in place of the text matched. */
export function replacementFor(replaceWith: string, matched: string): string {
	const text = replaceWith.replace(
		CODE,
		(written: string, number: string | undefined, sign: string | undefined) =>
			characterOf(number, sign) ?? written,
	);
	return withCapitalsOf(matched, text);
}
