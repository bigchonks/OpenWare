import { characterAt } from "./parse-xml.ts";

/** How the code of a character is read, as insert.symbol names it. */
export const CODE_KINDS = ["Unicode (hex)", "ASCII (decimal)", "ASCII (hex)"] as const;

export type CodeKind = (typeof CODE_KINDS)[number];

const UNICODE: CodeKind = "Unicode (hex)";

/** The digits of each kind of code. */
const DIGITS: Readonly<Record<CodeKind, RegExp>> = {
	"Unicode (hex)": /^[0-9a-f]{1,6}$/i,
	"ASCII (decimal)": /^\d{1,3}$/,
	"ASCII (hex)": /^[0-9a-f]{1,2}$/i,
};

/** The characters of the Windows Latin 1 code page, each at its code. */
const WINDOWS_LATIN = new TextDecoder("windows-1252").decode(
	Uint8Array.from({ length: 256 }, (_, code) => code),
);

/** What is no character to type: a control, a code not in use and the mark of an object. */
const NO_CHARACTER = /^[\p{Cc}\p{Cn}\uFFFC]$/u;
const LAST_CHARACTER = 0x10ffff;
/** The codes that stand for halves of characters. */
const HALVES = { first: 0xd800, last: 0xdfff };

function baseOf(kind: CodeKind): 10 | 16 {
	return kind === "ASCII (decimal)" ? 10 : 16;
}

function digitsOf(code: number, base: number): string {
	return code.toString(base).toUpperCase();
}

/** The character at a place in Unicode, or undefined where there can be none. */
function unicodeCharacter(code: number): string | undefined {
	const isHalf = code >= HALVES.first && code <= HALVES.last;
	return isHalf || code > LAST_CHARACTER ? undefined : characterAt(code);
}

/** The character that a typed code stands for, or undefined for a code of none. */
export function characterOfCode(typed: string, kind: CodeKind): string | undefined {
	const digits = kind === UNICODE ? typed.trim().replace(/^U\+/i, "") : typed.trim();
	if (!DIGITS[kind].test(digits)) return undefined;
	const code = Number.parseInt(digits, baseOf(kind));
	const character = kind === UNICODE ? unicodeCharacter(code) : WINDOWS_LATIN[code];
	return character === undefined || NO_CHARACTER.test(character) ? undefined : character;
}

/** The code of a character in Unicode, of four digits or more. */
export function unicodeOf(character: string): string {
	return digitsOf(character.codePointAt(0) ?? 0, 16).padStart(4, "0");
}

/** The code of a character, or undefined where the code page has none for it. */
export function codeOfCharacter(character: string, kind: CodeKind): string | undefined {
	if (kind === UNICODE) return unicodeOf(character);
	const code = WINDOWS_LATIN.indexOf(character);
	return code < 0 ? undefined : digitsOf(code, baseOf(kind));
}
