/** The one of `characters` whose code in hexadecimal digits is typed, or undefined for a code that none of them has. */
export function typedCharacter(code: string, characters: readonly string[]): string | undefined {
	const digits = code.trim().replace(/^U\+/i, "");
	if (!/^[0-9a-f]{1,6}$/i.test(digits)) return undefined;
	const codePoint = Number.parseInt(digits, 16);
	return characters.find((character) => character.codePointAt(0) === codePoint);
}
