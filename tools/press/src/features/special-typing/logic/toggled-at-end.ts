/** What Alt+X takes the place of, by its offsets in the text, and what it puts there. */
export interface Toggled {
	readonly start: number;
	readonly end: number;
	readonly text: string;
}

/** How codes and characters are turned into each other. */
export interface Codes {
	/** The character that hex digits name, or undefined for a code of none. */
	readonly characterOf: (digits: string) => string | undefined;
	readonly codeOf: (character: string) => string;
}

/** The hex digits at the end of a text that can be a code, as many as a code has at most. */
const DIGITS = /[0-9a-f]{2,6}$/i;
const FEWEST_DIGITS = 2;
const MARK = /U\+$/i;

/** The code that a text ends in: its longest run of digits that names a character, with the U+ before it. */
function codeAtEnd(text: string, { characterOf }: Codes): Toggled | undefined {
	const digits = DIGITS.exec(text)?.[0] ?? "";
	for (let count = digits.length; count >= FEWEST_DIGITS; count -= 1) {
		const character = characterOf(digits.slice(-count));
		if (character === undefined) continue;
		const before = text.slice(0, text.length - count);
		const start = before.replace(MARK, "").length;
		return { start, end: text.length, text: character };
	}
	return undefined;
}

/** What Alt+X does at the end of a text: a code becomes its character, any other character its code. */
export function toggledAtEnd(text: string, codes: Codes): Toggled | undefined {
	const code = codeAtEnd(text, codes);
	if (code !== undefined) return code;
	const last = [...text].at(-1);
	if (last === undefined) return undefined;
	return { start: text.length - last.length, end: text.length, text: codes.codeOf(last) };
}
