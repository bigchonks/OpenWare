import { COLUMN_BREAK, PAGE_BREAK } from "./edit-inline.ts";
import { characterAt } from "./parse-xml.ts";
import type { PatternStep } from "./text-pattern.ts";

// The characters that a search reads in the place of what the text writes as one and the same.
// Unicode keeps them for programs' own use, so no text holds them.

export const FOOTNOTE_MARK = "\uFDD0";
export const ENDNOTE_MARK = "\uFDD1";
export const GRAPHIC = "\uFDD2";
/** The mark of a paragraph that ends a section. */
export const SECTION_BREAK = "\uFDD3";

/** The characters that codes stand for, both in the text to find and in the one put in its place. */
const CHARACTERS: Readonly<Record<string, string>> = {
	p: "\n",
	t: "\t",
	l: "\v",
	n: COLUMN_BREAK,
	m: PAGE_BREAK,
	"+": "\u2014",
	"=": "\u2013",
	s: "\u00A0",
	"~": "\u2011",
	"-": "\u00AD",
	"%": "§",
	v: "¶",
	"^": "^",
};

/** The characters that codes stand for in the text to find alone. */
const FOUND_CHARACTERS: Readonly<Record<string, string>> = {
	f: FOOTNOTE_MARK,
	e: ENDNOTE_MARK,
	g: GRAPHIC,
	b: SECTION_BREAK,
};

/** The largest number a character has. */
const LAST_CHARACTER = 0x10ffff;

/** Finds a code: a character by its number, such as ^u8364, or a caret with the sign after it. */
export const CODE = /\^(?:u(\d{1,7})|(.))/gsu;

/** The character a code stands for wherever it is written, or undefined for one that stands for none. */
export function codedCharacter(
	number: string | undefined,
	sign: string | undefined,
): string | undefined {
	if (number === undefined) return CHARACTERS[sign ?? ""];
	const code = Number.parseInt(number, 10);
	return code > 0 && code <= LAST_CHARACTER ? characterAt(code) : undefined;
}

/** Whether a character is one of a line: not the mark at a paragraph's end. */
export function isInLine(character: string): boolean {
	return character !== "\n" && character !== SECTION_BREAK;
}

export function isSpace(character: string): boolean {
	return isInLine(character) && /\s/u.test(character);
}

/** What codes that stand for any character of a kind find. */
const KINDS: Readonly<Record<string, (character: string) => boolean>> = {
	"?": isInLine,
	"#": (character) => /\p{Nd}/u.test(character),
	$: (character) => /\p{L}/u.test(character),
};

/** What codes that stand for something other than one character find. */
const ITEMS: Readonly<Record<string, PatternStep>> = {
	d: { kind: "item", item: "field" },
	a: { kind: "item", item: "comment" },
};

/** What a code finds. */
export type CodeMeaning =
	| { readonly kind: "character"; readonly character: string }
	| { readonly kind: "any"; readonly fits: (character: string) => boolean }
	| { readonly kind: "spaces" }
	| { readonly kind: "item"; readonly step: PatternStep };

/** What a code in the text to find stands for, or undefined for one that stands for nothing. */
export function meaningOf(
	number: string | undefined,
	sign: string | undefined,
): CodeMeaning | undefined {
	const code = sign ?? "";
	const character = codedCharacter(number, sign) ?? FOUND_CHARACTERS[code];
	const [fits, step] = [KINDS[code], ITEMS[code]];
	if (character !== undefined) return { kind: "character", character };
	if (fits !== undefined) return { kind: "any", fits };
	if (step !== undefined) return { kind: "item", step };
	return code === "w" ? { kind: "spaces" } : undefined;
}
